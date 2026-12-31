from .auth.models import User  # noqa: F401
from datetime import datetime
import uuid

from fastapi_users_db_sqlalchemy.generics import GUID
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB

from .database import Base


class Game(Base):
    __tablename__ = "games"

    id = Column(String, primary_key=True)  # "chesscom_{id}" or "lichess_{id}"
    user_id = Column(GUID, ForeignKey("users.id"), nullable=False, index=True)
    platform = Column(String, nullable=False)
    platform_id = Column(String, nullable=False)
    pgn = Column(Text, nullable=False)
    white_username = Column(String, nullable=False)
    black_username = Column(String, nullable=False)
    player_color = Column(String, nullable=False)
    time_class = Column(String, nullable=False)
    time_control = Column(String, nullable=False)
    result = Column(String, nullable=False)  # win/loss/draw
    result_detail = Column(String)
    player_rating = Column(Integer, nullable=False)
    opponent_rating = Column(Integer, nullable=False)
    opening_eco = Column(String)
    opening_name = Column(String)
    num_moves = Column(Integer, nullable=False)
    played_at = Column(DateTime, nullable=False)
    platform_accuracy = Column(Float)
    accuracy = Column(Float, nullable=True)  # ChessInt-computed, stretched player-POV mean (services/accuracy.py)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("user_id", "platform", "platform_id"),
        Index("idx_games_user_played_at", "user_id", "played_at"),
        Index("idx_games_opening", "opening_eco"),
        Index("idx_games_time_class", "time_class"),
    )


class MoveAnalysis(Base):
    __tablename__ = "move_analyses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    game_id = Column(String, nullable=False, index=True)
    move_number = Column(Integer, nullable=False)  # ply index
    is_player_move = Column(Integer, nullable=False)
    fen_before = Column(Text, nullable=False)
    move_uci = Column(String, nullable=False)
    move_san = Column(String, nullable=False)
    eval_before = Column(Float)
    eval_after = Column(Float)
    best_move_uci = Column(String)
    best_move_san = Column(String)
    centipawn_loss = Column(Float, nullable=False, default=0)
    classification = Column(String, nullable=False)
    game_phase = Column(String, nullable=False)
    time_remaining = Column(Float)
    tactical_motifs = Column(Text)  # JSON array

    __table_args__ = (UniqueConstraint("game_id", "move_number"),)


class AnalysisJob(Base):
    __tablename__ = "analysis_jobs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(GUID, ForeignKey("users.id"), nullable=False, index=True)
    game_id = Column(String, unique=True, nullable=False)
    status = Column(String, nullable=False, default="pending")
    engine_depth = Column(Integer, default=20)
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    error = Column(Text)


class SyncState(Base):
    __tablename__ = "sync_state"

    user_id = Column(GUID, ForeignKey("users.id"), primary_key=True)
    platform = Column(String, primary_key=True)
    last_synced_at = Column(DateTime)
    last_game_time = Column(DateTime)
    cached_archives = Column(Text)  # JSON list


class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(GUID, ForeignKey("users.id"), nullable=False, index=True)
    generated_at = Column(DateTime, default=datetime.utcnow)
    games_count = Column(Integer, nullable=False)
    report_json = Column(Text, nullable=False)
    report_text = Column(Text, nullable=False)
    # 'own' (the user's Anthropic key) or 'platform'; NULL = legacy, i.e. platform.
    key_source = Column(String, nullable=True)


class AiUsage(Base):
    """One finished AI run (report or position analyzer), successful or not."""

    __tablename__ = "ai_usage"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(GUID, ForeignKey("users.id"), nullable=False, index=True)
    feature = Column(String, nullable=False)  # 'report' | 'position'
    key_source = Column(String, nullable=False)  # 'own' | 'premium' | 'platform'
    ok = Column(Boolean, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class Feedback(Base):
    """In-app feedback a user sent about the product."""

    __tablename__ = "feedback"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(GUID, ForeignKey("users.id"), nullable=False, index=True)
    kind = Column(String, nullable=False)
    area = Column(String, nullable=True)
    message = Column(Text, nullable=False)
    page = Column(String(200), nullable=True)  # path only, no query string
    locale = Column(String, nullable=False)
    can_contact = Column(Boolean, nullable=False, default=False)
    status = Column(String, nullable=False, default="new")  # new | planned | done | dismissed
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class PuzzleProgress(Base):
    __tablename__ = "puzzle_progress"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(GUID, ForeignKey("users.id"), nullable=False, index=True)
    move_analysis_id = Column(Integer, nullable=False, unique=True)  # FK to MoveAnalysis
    attempts = Column(Integer, nullable=False, default=0)
    successes = Column(Integer, nullable=False, default=0)
    last_seen = Column(DateTime)
    next_review = Column(DateTime)
    ease_factor = Column(Float, nullable=False, default=2.5)  # SM-2 ease factor
    interval_days = Column(Float, nullable=False, default=0)  # current interval in days
    created_at = Column(DateTime, default=datetime.utcnow)


class Payment(Base):
    """A Razorpay order for the position-analyzer premium unlock. Created in
    'created' status when the checkout order is opened; moves to 'paid' only
    after the payment signature is verified server-side."""

    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    # Nullable: on account deletion the row is kept (tax/refund records) with
    # user_id set to NULL.
    user_id = Column(GUID, ForeignKey("users.id"), nullable=True, index=True)
    razorpay_order_id = Column(String, unique=True, nullable=False)
    razorpay_payment_id = Column(String, nullable=True)
    amount_paise = Column(Integer, nullable=False)
    currency = Column(String, nullable=False)
    status = Column(String, nullable=False, default="created")
    created_at = Column(DateTime, default=datetime.utcnow)
    verified_at = Column(DateTime, nullable=True)


class AwardScan(Base):
    """Cached measurement payload for one public Chess.com profile.

    Holds only public data: a username and derived counts. No opponent
    identities are persisted beyond ISO country codes. Unauthenticated —
    this is the one table the public /api/awards router writes to.

    `measurements` uses the generic JSON type with a JSONB variant for
    Postgres: plain JSON also compiles under the SQLite engine the test
    suite runs against (JSONB is Postgres-only and fails to compile there).
    """

    __tablename__ = "award_scan"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    platform = Column(String, nullable=False, default="chesscom")
    username = Column(String, nullable=False, index=True)
    measurements = Column(JSON().with_variant(JSONB, "postgresql"), nullable=False, default=dict)
    archive_watermark = Column(String, nullable=True)
    games_parsed = Column(Integer, nullable=False, default=0)
    scanned_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("platform", "username", name="uq_award_scan_platform_username"),
    )


class WrappedResult(Base):
    """One ChessInt Wrapped year-in-review per public username (no login).

    `payload` is the validated WrappedPayload (see schemas_wrapped.py).
    `status` is "stats_only" until the optional move-of-the-year is verified,
    then "complete". `creator_ip_hash` is a salted hash, never a raw IP.
    """

    __tablename__ = "wrapped_result"

    id = Column(Integer, primary_key=True, autoincrement=True)
    platform = Column(String, nullable=False)
    username_lc = Column(String, nullable=False)
    year = Column(Integer, nullable=False)
    payload = Column(JSON().with_variant(JSONB, "postgresql"), nullable=False, default=dict)
    tz = Column(String, nullable=False)
    status = Column(String, nullable=False, default="stats_only")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    creator_ip_hash = Column(String, nullable=False, default="")

    __table_args__ = (
        UniqueConstraint("platform", "username_lc", "year", name="uq_wrapped_result_user_year"),
    )


class WrappedBlock(Base):
    """Opt-out list: usernames whose Wrapped must not be served or created."""

    __tablename__ = "wrapped_block"

    id = Column(Integer, primary_key=True, autoincrement=True)
    platform = Column(String, nullable=False)
    username_lc = Column(String, nullable=False)
    reason = Column(String, nullable=False, default="")
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("platform", "username_lc", name="uq_wrapped_block_user"),
    )
