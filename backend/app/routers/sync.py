import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException

from ..auth.deps import current_verified_user
from ..auth.models import User
from ..schemas import SyncStatus
from ..services.notify import notify_error
from ..services.sync_service import SyncService

logger = logging.getLogger(__name__)

router = APIRouter(tags=["sync"])

# Per-user sync status keyed by str(user_id).
# NOTE: in-memory and process-local. Under a multi-worker deployment
# (e.g. gunicorn --workers > 1) each worker has its own copy, so a user
# may POST /sync on one worker and read idle status from another. Fine for
# single-worker dev/staging; move to a shared store (Redis/DB) for scale-out.
_sync_status: dict[str, dict] = {}


async def _run_sync(user_id: str, lichess_username: str | None, chesscom_username: str | None):
    _sync_status[user_id] = {"status": "syncing", "games_fetched": 0, "message": "Starting sync..."}
    try:
        service = SyncService()
        count = await service.sync_all(
            user_id=user_id,
            lichess_username=lichess_username,
            chesscom_username=chesscom_username,
            status=_sync_status[user_id],
        )
        user_errors = _sync_status[user_id].get("user_errors")
        if user_errors:
            # Bad saved username (404): user-fixable, so say exactly what to fix.
            _sync_status[user_id] = {"status": "error", "games_fetched": count, "message": " ".join(user_errors)}
        else:
            _sync_status[user_id] = {"status": "done", "games_fetched": count, "message": "Sync complete"}
    except Exception as e:
        logger.warning("Sync failed: user=%s %r", user_id, e)
        _sync_status[user_id] = {"status": "error", "games_fetched": 0, "message": "Sync failed. Please try again later."}
        notify_error(
            f"sync:{type(e).__name__}",
            f"Sync failed: user={user_id} lichess={lichess_username} chesscom={chesscom_username} {repr(e)[:500]}",
        )


@router.post("/sync")
async def start_sync(user: User = Depends(current_verified_user)):
    if not (user.lichess_username or user.chesscom_username):
        raise HTTPException(400, "Link a Lichess or Chess.com username first")
    if _sync_status.get(str(user.id), {}).get("status") == "syncing":
        return {"message": "Sync already in progress"}
    asyncio.ensure_future(
        _run_sync(str(user.id), user.lichess_username, user.chesscom_username)
    )
    return {"message": "Sync started"}


@router.get("/sync/status", response_model=SyncStatus)
def get_sync_status(user: User = Depends(current_verified_user)):
    return SyncStatus(**_sync_status.get(str(user.id), {"status": "idle", "games_fetched": 0, "message": ""}))
