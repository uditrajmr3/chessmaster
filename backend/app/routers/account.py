"""Self-serve account deletion (DPDP / GDPR erasure)."""

import logging

from fastapi import APIRouter, Depends, HTTPException
from fastapi_users.exceptions import InvalidPasswordException  # noqa: F401
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth.deps import current_active_user
from ..auth.models import User
from ..auth.users import UserManager, auth_backend, get_user_manager
from ..database import get_db
from ..models import AiUsage, AnalysisJob, Feedback, Game, MoveAnalysis, Payment, PuzzleProgress, Report, SyncState
from ..services.notify import notify

logger = logging.getLogger(__name__)

router = APIRouter(tags=["account"])


class DeleteAccountRequest(BaseModel):
    password: str


@router.delete("/users/me/account")
async def delete_account(
    body: DeleteAccountRequest,
    user: User = Depends(current_active_user),
    user_manager: UserManager = Depends(get_user_manager),
    db: Session = Depends(get_db),
):
    """Permanently delete the caller's account and all their data.

    Payments are kept but anonymised (user_id -> NULL) for tax/refund records.
    """
    verified, _ = user_manager.password_helper.verify_and_update(
        body.password, user.hashed_password
    )
    if not verified:
        raise HTTPException(400, "Incorrect password.")

    uid = user.id
    try:
        game_ids = db.query(Game.id).filter(Game.user_id == uid)
        db.query(MoveAnalysis).filter(MoveAnalysis.game_id.in_(game_ids)).delete(
            synchronize_session=False
        )
        db.query(Game).filter(Game.user_id == uid).delete(synchronize_session=False)
        for model in (AnalysisJob, SyncState, Report, PuzzleProgress, AiUsage, Feedback):
            db.query(model).filter(model.user_id == uid).delete(synchronize_session=False)
        db.query(Payment).filter(Payment.user_id == uid).update(
            {"user_id": None}, synchronize_session=False
        )
        db.query(User).filter(User.id == uid).delete(synchronize_session=False)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Account deletion failed")
        raise HTTPException(500, "Could not delete account. Please try again.")

    try:
        notify(f"🗑️ Account deleted: user {uid}")
    except Exception:  # noqa: BLE001 - alert must never break deletion
        logger.warning("Account deletion notification failed")

    # Same cookie-clearing response as /auth/logout.
    return await auth_backend.transport.get_logout_response()
