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
    "path,code",
    [
        ("/api/public/wrapped/chesscom/a", 422),
        ("/api/public/wrapped/chesscom/has%20space", 422),
        ("/api/public/wrapped/chesscom/abc%0A", 422),
        ("/api/public/wrapped/other/hikaru", 422),
        ("/api/public/wrapped/CHESSCOM/hikaru", 422),
        ("/api/public/wrapped/chesscom/foo/../x", 422),
    ],
)
def test_bad_platform_or_username_422(client, path, code):
    # The client collapses `foo/../x` to `x` (1 char), so it is 422 as well.
    assert client.get(path).status_code == code
    assert client.put(path, json=payload()).status_code == code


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


def test_move_put_preserves_updated_at_and_guard(client, db, monkeypatch):
    async def ok(platform, username, move):
        return True

    monkeypatch.setattr(wrapped_router, "verify_move", ok)
    client.put(URL, json=payload())
    age(db, 30)
    before = db.query(WrappedResult).one().updated_at
    assert client.put(MOVE_URL, json=move_body()).status_code == 200
    db.expire_all()
    assert db.query(WrappedResult).one().updated_at == before
    # still old enough to refresh
    assert client.put(URL, json=payload()).status_code == 201


def test_concurrent_overwrite_loses_race_409(client, db, monkeypatch):
    from sqlalchemy import update
    from sqlalchemy.orm.attributes import set_committed_value

    client.put(URL, json=payload())
    age(db, 30)
    real = wrapped_router._get_row

    def racing(db_, platform, username_lc):
        row = real(db_, platform, username_lc)
        stale = row.updated_at
        # A rival request overwrites between our check and our write.
        db_.execute(
            update(WrappedResult)
            .where(WrappedResult.id == row.id)
            .values(updated_at=datetime.utcnow())
            .execution_options(synchronize_session=False)
        )
        db_.commit()
        set_committed_value(row, "updated_at", stale)
        return row

    monkeypatch.setattr(wrapped_router, "_get_row", racing)
    assert client.put(URL, json=payload()).status_code == 409


def test_move_put_loses_race_to_stats_overwrite_409(client, db, monkeypatch):
    client.put(URL, json=payload())
    age(db, 30)

    async def verify_then_overwrite(platform, username, move):
        # A stats refresh commits while the verifier is "on the network".
        row = db.query(WrappedResult).one()
        data = dict(row.payload)
        data["totals"] = {**data["totals"], "games": 777}
        row.payload = data
        row.updated_at = datetime.utcnow()
        db.commit()
        return True

    monkeypatch.setattr(wrapped_router, "verify_move", verify_then_overwrite)
    assert client.put(MOVE_URL, json=move_body()).status_code == 409
    body = client.get(URL).json()
    assert body["payload"]["totals"]["games"] == 777
    assert body["payload"]["move"] is None
    assert body["status"] == "stats_only"


def test_two_move_puts_second_409(client, db, monkeypatch):
    client.put(URL, json=payload())

    async def verify_then_rival(platform, username, move):
        # A rival move PUT completes first, during our verification.
        row = db.query(WrappedResult).one()
        data = dict(row.payload)
        data["move"] = move_body()
        row.payload = data
        row.status = "complete"
        db.commit()
        return True

    monkeypatch.setattr(wrapped_router, "verify_move", verify_then_rival)
    assert client.put(MOVE_URL, json=move_body()).status_code == 409
    assert client.get(URL).json()["status"] == "complete"
