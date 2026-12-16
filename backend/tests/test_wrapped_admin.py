"""Admin block for Wrapped + the daily Telegram summary."""

import copy
from datetime import datetime, timedelta

import pytest

from app.models import WrappedBlock, WrappedResult
from app.routers import wrapped as wrapped_router
from app.scripts import wrapped_daily_summary as summary
from app.services.awards.ratelimit import SlidingWindowLimiter
from tests.test_admin import admin_client  # noqa: F401  (fixture)
from tests.test_wrapped_models import VALID

BLOCK = "/api/admin/wrapped/block"
BLOCKS = "/api/admin/wrapped/blocks"


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    monkeypatch.setattr(wrapped_router, "_stats_limiter", SlidingWindowLimiter(30, 3600))
    monkeypatch.setattr(wrapped_router, "_move_limiter", SlidingWindowLimiter(30, 3600))
    monkeypatch.setattr(wrapped_router, "notify_error", lambda key, text: None)


def _result(db, platform="chesscom", username_lc="hikaru", status="stats_only", created=None):
    db.add(
        WrappedResult(
            platform=platform, username_lc=username_lc, year=2026,
            payload=copy.deepcopy(VALID), tz="UTC", status=status,
            created_at=created or datetime.utcnow(),
        )
    )
    db.commit()


def test_block_requires_admin_403(client):
    # require_admin deliberately answers 404 (never advertises /api/admin/*), so
    # "denied" here is 404, matching tests/test_admin.py.
    # anonymous
    assert client.post(BLOCK, json={"platform": "chesscom", "username": "x1"}).status_code == 404
    assert client.get(BLOCKS).status_code == 404
    # logged-in non-admin
    client.post("/api/auth/register", json={"email": "u@test.com", "password": "pw12345678"})
    client.post("/api/auth/login", data={"username": "u@test.com", "password": "pw12345678"})
    assert client.post(BLOCK, json={"platform": "chesscom", "username": "x1"}).status_code == 404
    assert client.get(BLOCKS).status_code == 404


def test_block_deletes_result_and_blocks_put(admin_client, db):
    _result(db)
    r = admin_client.post(BLOCK, json={"platform": "chesscom", "username": " HiKaru ", "reason": "asked"})
    assert r.status_code == 201, r.text
    assert db.query(WrappedResult).count() == 0
    assert db.query(WrappedBlock).one().username_lc == "hikaru"
    url = "/api/public/wrapped/chesscom/hikaru"
    assert admin_client.get(url).status_code == 404
    body = copy.deepcopy(VALID)
    body["move"] = None
    assert admin_client.put(url, json=body).status_code == 403


def test_block_is_idempotent_and_only_that_platform(admin_client, db):
    _result(db, platform="lichess")
    for _ in range(2):
        assert admin_client.post(BLOCK, json={"platform": "chesscom", "username": "hikaru"}).status_code == 201
    assert db.query(WrappedBlock).count() == 1
    assert db.query(WrappedResult).count() == 1  # lichess row untouched
    rows = admin_client.get(BLOCKS).json()
    assert [(b["platform"], b["username"]) for b in rows] == [("chesscom", "hikaru")]


@pytest.mark.parametrize("name", ["a", "bad/name", "a b", "x..y", "ok?x", "x#y"])
def test_block_rejects_bad_username_422(admin_client, name):
    assert admin_client.post(BLOCK, json={"platform": "chesscom", "username": name}).status_code == 422


def test_daily_summary_counts_last_24h(db, monkeypatch):
    now = datetime.utcnow()
    _result(db, "chesscom", "a1", "complete", now - timedelta(hours=1))
    _result(db, "lichess", "b1", "stats_only", now - timedelta(hours=5))
    _result(db, "chesscom", "old", "complete", now - timedelta(hours=30))
    sent = []
    monkeypatch.setattr(summary, "notify", sent.append)
    summary.run(db)
    assert len(sent) == 1
    assert sent[0] == "Wrapped last 24h: 2 created (chesscom 1, lichess 1), 1 complete"
