"""Best-effort log of AI runs. Never raises into the caller."""

import logging

from ..database import SessionLocal
from ..models import AiUsage

logger = logging.getLogger(__name__)


def record_ai_usage(user_id, feature: str, key_source: str, ok: bool) -> None:
    """Write one ai_usage row in its own short sync session."""
    try:
        db = SessionLocal()
        try:
            db.add(AiUsage(user_id=user_id, feature=feature, key_source=key_source, ok=ok))
            db.commit()
        finally:
            db.close()  # closing also rolls back an uncommitted transaction
    except Exception as e:  # noqa: BLE001 - logging must never break the request
        logger.warning("ai_usage logging failed: %s", type(e).__name__)
