"""Shared test fixtures: in-memory SQLite DB, FastAPI test client, sample data factories."""

import os

# Disable Telegram owner alerts for the whole test run. These MUST be set before
# any `app` import: pydantic-settings reads env vars over backend/.env, and the
# empty string overrides whatever the developer's .env holds.
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_CHAT_ID"] = ""

import asyncio
import json
from datetime import datetime

# Fixed test user UUID used as the default `user_id` in make_game() and other helpers.
# This is a TEST-FIXTURE constant only — it is NOT the old production placeholder UUID
# that was removed in Task 11.  Do not change this value; many tests depend on it
# matching make_game()'s default parameter.
TEST_USER_ID = "00000000-0000-0000-0000-000000000001"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import StaticPool, create_engine, func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.auth.models import User
from app.config import settings
from app.database import Base, get_async_db, get_db
from app.main import app
from app.models import AnalysisJob, Game, MoveAnalysis, PuzzleProgress, Report, SyncState


@pytest.fixture(autouse=True, scope="session")
def _disable_telegram_notifications():
    """Belt-and-braces: null the Telegram settings so notify() is a no-op in tests.

    Env vars above already blank them; this covers any settings instance that
    was loaded before conftest ran (e.g. a plugin importing app.config early).
    Tests that need a token monkeypatch it and monkeypatch restores None afterward.
    """
    settings.telegram_bot_token = None
    settings.telegram_chat_id = None
    yield

# ── In-memory SQLite engine (single shared connection via StaticPool) ────────

TEST_ENGINE = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestSession = sessionmaker(bind=TEST_ENGINE, autoflush=False, autocommit=False)

# ── Async in-memory SQLite engine (for fastapi-users which needs async session) ─

ASYNC_TEST_ENGINE = create_async_engine(
    "sqlite+aiosqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
AsyncTestSession = async_sessionmaker(
    bind=ASYNC_TEST_ENGINE, expire_on_commit=False, autoflush=False
)


@pytest.fixture(autouse=True)
def _ai_usage_uses_test_db(monkeypatch):
    """The usage logger opens its own session: keep it off the real database."""
    monkeypatch.setattr("app.services.ai_usage.SessionLocal", TestSession)


@pytest.fixture()
def db():
    """Yield a fresh DB session with all tables created, torn down after each test."""
    # Create tables in both the sync engine (for regular ORM access in tests)
    # and the async engine (for fastapi-users which requires an async session).
    Base.metadata.create_all(bind=TEST_ENGINE)

    async def _async_create():
        async with ASYNC_TEST_ENGINE.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    asyncio.run(_async_create())

    session = TestSession()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=TEST_ENGINE)

        async def _async_drop():
            async with ASYNC_TEST_ENGINE.begin() as conn:
                await conn.run_sync(Base.metadata.drop_all)

        asyncio.run(_async_drop())


@pytest.fixture()
def client(db):
    """FastAPI TestClient wired to the in-memory DB.

    Overrides get_db (sync) and get_async_db (async) so both the chess data
    layer and the FastAPI-Users layer use the in-memory SQLite test sessions.
    """
    def _override_get_db():
        try:
            yield db
        finally:
            pass

    async def _override_get_async_db():
        async with AsyncTestSession() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_async_db] = _override_get_async_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def verified_user_client(client, db):
    """Register, verify, and log in a user; return a DISTINCT authenticated TestClient.

    Uses `client` only for the registration step (dependency overrides are already
    in place on `app` at that point).  The actual authenticated session is held by a
    separate TestClient instance so that tests taking both `client` and
    `verified_user_client` see an unauthenticated client vs. an authenticated one.
    """
    r = client.post("/api/auth/register", json={"email": "a@test.com", "password": "pw12345678"})
    assert r.status_code == 201, r.text

    # The user is stored in the async SQLite engine (fastapi-users uses async).
    # Set is_verified=True directly via the async session.
    async def _verify_user():
        async with AsyncTestSession() as session:
            result = await session.execute(
                select(User).where(func.lower(User.email) == "a@test.com")
            )
            u = result.scalar_one()
            u.is_verified = True
            await session.commit()

    asyncio.run(_verify_user())

    # Create a SEPARATE TestClient so its cookie jar is independent of `client`.
    # The app.dependency_overrides set by the `client` fixture are still in effect
    # on the shared `app` object, so the new client uses the same in-memory DB.
    with TestClient(app) as authed_client:
        login = authed_client.post("/api/auth/login", data={"username": "a@test.com", "password": "pw12345678"})
        assert login.status_code in (200, 204), login.text
        yield authed_client


# ── Factory helpers ──────────────────────────────────────────────────────────

def make_game(
    db,
    *,
    id="chesscom_test1",
    user_id=TEST_USER_ID,
    platform="chesscom",
    platform_id="test1",
    result="win",
    player_color="white",
    opening_eco="B12",
    opening_name="Caro-Kann Defense",
    player_rating=1500,
    opponent_rating=1480,
    time_class="rapid",
    played_at=None,
    platform_accuracy=None,
) -> Game:
    g = Game(
        id=id,
        user_id=user_id,
        platform=platform,
        platform_id=platform_id,
        pgn='[Event "Test"]\\n1. e4 c6 *',
        white_username="csense2653" if player_color == "white" else "opponent",
        black_username="opponent" if player_color == "white" else "csense2653",
        player_color=player_color,
        time_class=time_class,
        time_control="600",
        result=result,
        result_detail="resign" if result == "win" else "checkmated" if result == "loss" else "draw",
        player_rating=player_rating,
        opponent_rating=opponent_rating,
        opening_eco=opening_eco,
        opening_name=opening_name,
        num_moves=30,
        played_at=played_at or datetime(2025, 6, 15, 12, 0),
        platform_accuracy=platform_accuracy,
    )
    db.add(g)
    db.commit()
    return g


def make_move_analysis(
    db,
    *,
    game_id="chesscom_test1",
    move_number=0,
    is_player_move=1,
    classification="good",
    centipawn_loss=5.0,
    game_phase="opening",
    eval_before=50.0,
    eval_after=45.0,
    time_remaining=300.0,
    tactical_motifs=None,
) -> MoveAnalysis:
    m = MoveAnalysis(
        game_id=game_id,
        move_number=move_number,
        is_player_move=is_player_move,
        fen_before="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
        move_uci="e2e4",
        move_san="e4",
        eval_before=eval_before,
        eval_after=eval_after,
        best_move_uci="e2e4",
        best_move_san="e4",
        centipawn_loss=centipawn_loss,
        classification=classification,
        game_phase=game_phase,
        time_remaining=time_remaining,
        tactical_motifs=json.dumps(tactical_motifs) if tactical_motifs else None,
    )
    db.add(m)
    db.commit()
    return m


def make_blunder(
    db,
    *,
    game_id="chesscom_test1",
    move_number=0,
    centipawn_loss=200.0,
    game_phase="middlegame",
    best_move_uci="d2d4",
    best_move_san="d4",
    move_uci="e2e4",
    move_san="e4",
    tactical_motifs=None,
) -> MoveAnalysis:
    """Create a blunder move analysis (convenience wrapper)."""
    m = MoveAnalysis(
        game_id=game_id,
        move_number=move_number,
        is_player_move=1,
        fen_before="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
        move_uci=move_uci,
        move_san=move_san,
        eval_before=150.0,
        eval_after=-50.0,
        best_move_uci=best_move_uci,
        best_move_san=best_move_san,
        centipawn_loss=centipawn_loss,
        classification="blunder",
        game_phase=game_phase,
        time_remaining=300.0,
        tactical_motifs=json.dumps(tactical_motifs) if tactical_motifs else None,
    )
    db.add(m)
    db.commit()
    return m
