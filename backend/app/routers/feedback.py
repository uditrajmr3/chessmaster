"""In-app feedback from signed-in, verified users."""

import logging
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from ..auth.deps import current_verified_user
from ..auth.models import User
from ..database import get_db
from ..models import Feedback
from ..services.awards.ratelimit import SlidingWindowLimiter
from ..services.notify import notify
from ..services.report_generator import normalize_locale

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/feedback", tags=["feedback"])

FeedbackKind = Literal["feature", "like", "dislike", "improvement", "broken"]
FeedbackArea = Literal[
    "app", "dashboard", "games", "weaknesses", "report", "puzzles",
    "openings", "position", "learn", "wrapped", "other",
]
FeedbackStatus = Literal["new", "planned", "done", "dismissed"]

_limiter = SlidingWindowLimiter(max_events=10, window_seconds=3600)


class FeedbackIn(BaseModel):
    kind: FeedbackKind
    area: FeedbackArea | None = None
    message: str = Field(max_length=10_000)
    page: str | None = None
    locale: str | None = None
    can_contact: bool = False

    @field_validator("message")
    @classmethod
    def _trimmed_length(cls, v: str) -> str:
        v = v.strip()
        if not 5 <= len(v) <= 2000:
            raise ValueError("Message must be 5 to 2000 characters.")
        return v


def _path_only(page: str | None) -> str | None:
    """Drop scheme, host, query and fragment: they can carry tokens."""
    try:
        path = urlsplit(page or "").path
    except ValueError:
        return None
    return path[:200] if path.startswith("/") else None


def _alert(row: Feedback, email: str | None) -> None:
    # Plain text: notify() sets no parse_mode, so user text needs no escaping.
    lines = [
        f"💬 Feedback: {row.kind}",
        f"Area: {row.area or '-'}",
        f"Page: {row.page or '-'}",
    ]
    if email:
        lines.append(f"OK to email: {email}")
    lines.append(row.message[:500])
    try:
        notify("\n".join(lines))
    except Exception as e:  # noqa: BLE001 - the feedback is already saved
        logger.warning("Feedback alert failed: %s", type(e).__name__)


@router.post("", status_code=201)
async def submit_feedback(
    body: FeedbackIn,
    user: User = Depends(current_verified_user),
    db: Session = Depends(get_db),
):
    if not _limiter.allow(str(user.id)):
        raise HTTPException(429, "Too much feedback in an hour. Please try again later.")
    row = Feedback(
        user_id=user.id,
        kind=body.kind,
        area=body.area,
        message=body.message,
        page=_path_only(body.page),
        locale=normalize_locale(body.locale),
        can_contact=body.can_contact,
    )
    db.add(row)
    db.commit()
    _alert(row, user.email if body.can_contact else None)
    return {"ok": True}
