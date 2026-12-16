"""Public Wrapped endpoints: read, guarded write, rate limit, move verification."""

import copy
from datetime import datetime, timedelta

import pytest

from app.models import WrappedBlock, WrappedResult
from app.routers import wrapped as wrapped_router
from app.services.awards.ratelimit import SlidingWindowLimiter
from tests.test_wrapped_models import VALID

URL = "/api/public/wrapped/chesscom/hikaru"
MOVE_URL = URL + "/move"


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    monkeypatch.setattr(wrapped_router, "_stats_limiter", SlidingWindowLimiter(30, 3600))
    monkeypatch.setattr(wrapped_router, "_move_limiter", SlidingWindowLimiter(30, 3600))
    alerts = []
    monkeypatch.setattr(wrapped_router, "notify_error", lambda key, text: alerts.append(key))
    return alerts


def payload(with_move=False):
    d = copy.deepcopy(VALID)
    if not with_move:
        d["move"] = None
    return d


def move_body():
    return copy.deepcopy(VALID["move"])


def age(db, hours):
    row = db.query(WrappedResult).one()
    row.updated_at = datetime.utcnow() - timedelta(hours=hours)
    db.commit()


def test_get_missing_404(client):
    assert client.get(URL).status_code == 404


def test_put_then_get_returns_payload_status_stats_only(client):
    r = client.put(URL, json=payload(with_move=True))
    assert r.status_code == 201
    g = client.get(URL)
    assert g.status_code == 200
    body = g.json()
    assert body["status"] == "stats_only"
    assert body["payload"]["move"] is None  # unverified client move is never stored
    assert body["payload"]["totals"]["games"] == 300
    assert body["updated_at"].endswith("Z")
    # uppercase path resolves to the same record
    assert client.get("/api/public/wrapped/chesscom/HIKARU").status_code == 200


def test_get_old_result_still_served(client, db):
    client.put(URL, json=payload())
    age(db, 72)
    assert client.get(URL).status_code == 200


def test_put_within_24h_conflicts_409(client):
    assert client.put(URL, json=payload()).status_code == 201
    assert client.put(URL, json=payload()).status_code == 409


def test_put_after_24h_overwrites(client, db):
    client.put(URL, json=payload())
    age(db, 25)
    p = payload()
    p["totals"]["games"] = 999
    assert client.put(URL, json=p).status_code == 201
    assert client.get(URL).json()["payload"]["totals"]["games"] == 999
    assert db.query(WrappedResult).count() == 1


def test_blocked_user_get_404_and_put_403(client, db):
    db.add(WrappedBlock(platform="chesscom", username_lc="hikaru", reason="request"))
    db.commit()
    assert client.get(URL).status_code == 404
    assert client.put(URL, json=payload()).status_code == 403
    assert client.put(MOVE_URL, json=move_body()).status_code == 404


@pytest.mark.parametrize(
    "path",
    [
        "/api/public/wrapped/chesscom/foo/../x",
        "/api/public/wrapped/chesscom/a",
        "/api/public/wrapped/chesscom/has%20space",
        "/api/public/wrapped/chesscom/abc%0A",
        "/api/public/wrapped/other/hikaru",
        "/api/public/wrapped/CHESSCOM/hikaru",
    ],
)
def test_bad_platform_or_username_422(client, path):
    assert client.get(path).status_code in (404, 422)
    r = client.put(path, json=payload())
    assert r.status_code in (404, 422)
    if "foo/../x" not in path:
        assert r.status_code == 422
        assert client.get(path).status_code == 422


def test_payload_platform_username_must_match_path_422(client):
    p = payload()
    p["username"] = "someoneelse"
    assert client.put(URL, json=p).status_code == 422
    p = payload()
    p["platform"] = "lichess"
    assert client.put(URL, json=p).status_code == 422


def test_write_rate_limit_429_on_31st(client):
    codes = [client.put(URL, json=payload()).status_code for _ in range(31)]
    assert codes[0] == 201
    assert 429 not in codes[:30]
    assert codes[30] == 429


def test_rate_limit_ignores_spoofed_x_forwarded_for(client):
    last = None
    for i in range(31):
        last = client.put(
            URL,
            json=payload(),
            headers={"CF-Connecting-IP": "9.9.9.9", "X-Forwarded-For": f"1.2.3.{i}"},
        ).status_code
    assert last == 429


def test_refresh_keeps_verified_move(client, db, monkeypatch):
    async def ok(platform, username, move):
        return True

    monkeypatch.setattr(wrapped_router, "verify_move", ok)
    client.put(URL, json=payload())
    assert client.put(MOVE_URL, json=move_body()).status_code == 200
    age(db, 30)
    assert client.put(URL, json=payload()).status_code == 201
    body = client.get(URL).json()
    assert body["status"] == "complete"
    assert body["payload"]["move"]["gameRef"] == "abcd1234"


def test_move_put_verified_sets_complete(client, monkeypatch):
    seen = []

    async def ok(platform, username, move):
        seen.append((platform, username, move.gameRef))
        return True

    monkeypatch.setattr(wrapped_router, "verify_move", ok)
    client.put(URL, json=payload())
    r = client.put(MOVE_URL, json=move_body())
    assert r.status_code == 200
    assert seen == [("chesscom", "hikaru", "abcd1234")]
    body = client.get(URL).json()
    assert body["status"] == "complete"
    assert body["payload"]["move"]["san"] == "Nxe5+"


@pytest.mark.parametrize("mode", ["false", "raises"])
def test_move_put_rejected_keeps_stats_422(client, monkeypatch, _isolate, mode):
    async def bad(platform, username, move):
        if mode == "raises":
            raise RuntimeError("boom")
        return False

    monkeypatch.setattr(wrapped_router, "verify_move", bad)
    client.put(URL, json=payload())
    assert client.put(MOVE_URL, json=move_body()).status_code == 422
    body = client.get(URL).json()
    assert body["status"] == "stats_only"
    assert body["payload"]["move"] is None
    assert _isolate == ["wrapped_move_verify"]


def test_move_put_when_complete_409(client, monkeypatch):
    async def ok(platform, username, move):
        return True

    monkeypatch.setattr(wrapped_router, "verify_move", ok)
    client.put(URL, json=payload())
    assert client.put(MOVE_URL, json=move_body()).status_code == 200
    assert client.put(MOVE_URL, json=move_body()).status_code == 409


def test_move_put_without_stats_404(client):
    assert client.put(MOVE_URL, json=move_body()).status_code == 404
