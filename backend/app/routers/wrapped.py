"""Public ChessInt Wrapped endpoints. NO AUTHENTICATION.

The client computes the stats and PUTs them; the server only validates shape
(schemas_wrapped), guards overwrites, rate-limits writes per IP, and, for the
optional move of the year, asks `verify_move` to confirm it against the
platform's public game data. A client-supplied move is never trusted.
"""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from ..config import settings
from ..database import get_db
from ..models import WrappedBlock, WrappedResult
from ..schemas_wrapped import USERNAME_RE, MoveOfYear, WrappedPayload, WrappedRecordOut
from ..services.awards.ratelimit import SlidingWindowLimiter
from ..services.client_ip import client_ip
from ..services.notify import notify_error
from ..services.wrapped_verify import verify_move

router = APIRouter(prefix="/public/wrapped", tags=["wrapped"])

YEAR = 2026
OVERWRITE_GUARD = timedelta(hours=24)

# Separate budgets so a heavy stats session cannot starve the move check.
_stats_limiter = SlidingWindowLimiter(max_events=30, window_seconds=3600)
_move_limiter = SlidingWindowLimiter(max_events=30, window_seconds=3600)


def _key(platform: str, username: str) -> str:
    # fullmatch, not `$`: Python's `$` accepts a trailing newline ("%0A").
    if platform not in ("chesscom", "lichess"):
        raise HTTPException(422, "Unknown platform.")
    if not re.fullmatch(USERNAME_RE.strip("^$"), username):
        raise HTTPException(422, "Invalid username.")
    return username.lower()


def _is_blocked(db, platform: str, username_lc: str) -> bool:
    return (
        db.execute(
            select(WrappedBlock.id).where(
                WrappedBlock.platform == platform, WrappedBlock.username_lc == username_lc
            )
        ).first()
        is not None
    )


def _get_row(db, platform: str, username_lc: str):
    return db.execute(
        select(WrappedResult).where(
            WrappedResult.platform == platform,
            WrappedResult.username_lc == username_lc,
            WrappedResult.year == YEAR,
        )
    ).scalar_one_or_none()


def _out(row: WrappedResult) -> WrappedRecordOut:
    return WrappedRecordOut(
        payload=WrappedPayload.model_validate(row.payload),
        status=row.status,
        updated_at=row.updated_at.isoformat() + "Z",
    )


def _ip_hash(request: Request) -> str:
    return hashlib.sha256((client_ip(request) + settings.secret_key).encode()).hexdigest()[:32]


@router.get("/{platform}/{username}", response_model=WrappedRecordOut)
def get_wrapped(platform: str, username: str, db=Depends(get_db)):
    username_lc = _key(platform, username)
    if _is_blocked(db, platform, username_lc):
        raise HTTPException(404, "No Wrapped found.")
    row = _get_row(db, platform, username_lc)
    if row is None:
        raise HTTPException(404, "No Wrapped found.")
    return _out(row)


@router.put("/{platform}/{username}", status_code=201)
def put_wrapped(
    platform: str, username: str, body: WrappedPayload, request: Request, db=Depends(get_db)
):
    username_lc = _key(platform, username)
    if body.platform != platform or body.username.lower() != username_lc:
        raise HTTPException(422, "Payload does not match the URL.")
    if _is_blocked(db, platform, username_lc):
        raise HTTPException(403, "This Wrapped is not available.")
    if not _stats_limiter.allow(client_ip(request)):
        raise HTTPException(429, "Too many requests. Try again later.")

    row = _get_row(db, platform, username_lc)
    now = datetime.utcnow()
    if row is not None and now - row.updated_at < OVERWRITE_GUARD:
        raise HTTPException(409, "A recent Wrapped already exists.")

    data = body.model_dump(mode="json")
    # The move is only ever set by the verified move endpoint; a refresh keeps it.
    kept_move = None
    if row is not None and row.status == "complete":
        kept_move = (row.payload or {}).get("move")
    data["move"] = kept_move
    status = "complete" if kept_move else "stats_only"

    if row is None:
        db.add(
            WrappedResult(
                platform=platform,
                username_lc=username_lc,
                year=YEAR,
                payload=data,
                tz=body.tz,
                status=status,
                creator_ip_hash=_ip_hash(request),
            )
        )
    else:
        # Compare-and-swap on updated_at: a concurrent overwrite that won the
        # race changed it, so we match zero rows and answer 409.
        res = db.execute(
            update(WrappedResult)
            .where(WrappedResult.id == row.id, WrappedResult.updated_at == row.updated_at)
            .values(
                payload=data,
                tz=body.tz,
                status=status,
                creator_ip_hash=_ip_hash(request),
                updated_at=now,
            )
            .execution_options(synchronize_session=False)
        )
        if res.rowcount == 0:
            db.rollback()
            raise HTTPException(409, "A recent Wrapped already exists.")
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A recent Wrapped already exists.")
    return {"status": status}


@router.put("/{platform}/{username}/move")
async def put_move(
    platform: str, username: str, body: MoveOfYear, request: Request, db=Depends(get_db)
):
    username_lc = _key(platform, username)
    if _is_blocked(db, platform, username_lc):
        raise HTTPException(404, "No Wrapped found.")
    if not _move_limiter.allow(client_ip(request)):
        raise HTTPException(429, "Too many requests. Try again later.")
    row = _get_row(db, platform, username_lc)
    if row is None:
        raise HTTPException(404, "No Wrapped found.")
    if row.status == "complete":
        raise HTTPException(409, "This Wrapped already has a move.")

    row_id, seen_at, seen_payload = row.id, row.updated_at, dict(row.payload or {})
    try:
        ok = await verify_move(platform, username_lc, body)
        err = None
    except Exception as e:  # noqa: BLE001 - any verifier failure means "not verified"
        ok, err = False, repr(e)
    if not ok:
        notify_error(
            "wrapped_move_verify",
            f"Wrapped move not verified: {platform}/{username_lc} game={body.gameRef} "
            f"{'error=' + err if err else 'rejected'}",
        )
        raise HTTPException(422, "Could not verify that move.")

    data = seen_payload
    data["move"] = body.model_dump(mode="json")
    # updated_at means "stats age" (it drives the 24h overwrite guard), so the
    # move write must not bump it: setting it explicitly also suppresses onupdate.
    # Compare-and-swap: verify_move awaited over the network, so a stats overwrite
    # or another move may have landed meanwhile. Match on the updated_at and status
    # we read, else 409 and leave the newer row untouched.
    res = db.execute(
        update(WrappedResult)
        .where(
            WrappedResult.id == row_id,
            WrappedResult.updated_at == seen_at,
            WrappedResult.status != "complete",
        )
        .values(payload=data, status="complete", updated_at=seen_at)
        .execution_options(synchronize_session=False)
    )
    if res.rowcount == 0:
        db.rollback()
        raise HTTPException(409, "This Wrapped changed while the move was being checked.")
    db.commit()
    return {"status": "complete"}
