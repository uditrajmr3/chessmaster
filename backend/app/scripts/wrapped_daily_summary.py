"""Daily Telegram summary of ChessInt Wrapped activity.

Run (cron, inside the api container):
    python -m app.scripts.wrapped_daily_summary

Honours TELEGRAM_ALERTS_ENABLED through services.notify.
"""

from datetime import datetime, timedelta

from sqlalchemy import select

from app.models import WrappedResult
from app.services.notify import notify


def run(session) -> str:
    since = datetime.utcnow() - timedelta(hours=24)
    rows = session.execute(
        select(WrappedResult.platform, WrappedResult.status).where(WrappedResult.created_at >= since)
    ).all()
    chesscom = sum(1 for p, _ in rows if p == "chesscom")
    lichess = sum(1 for p, _ in rows if p == "lichess")
    complete = sum(1 for _, s in rows if s == "complete")
    text = (
        f"Wrapped last 24h: {len(rows)} created (chesscom {chesscom}, lichess {lichess}), "
        f"{complete} complete"
    )
    notify(text)
    return text


def main() -> None:
    from app.database import SessionLocal

    with SessionLocal() as session:
        run(session)


if __name__ == "__main__":
    main()
