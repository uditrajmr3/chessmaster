"""A user's own Anthropic key powers uncapped AI Coach reports, plus AI usage tracking.

Anthropic is always mocked; notify_error is always patched.
"""

import asyncio
import io
import json
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import anthropic
import httpx
import pytest
from cryptography.fernet import Fernet
from sqlalchemy import func, select

from app import config
from app.auth.models import User
from app.models import AiUsage, Report
from app.routers import report as report_router
from app.services import report_generator as rg
from app.services.position_vision import PositionReadError
from tests.conftest import TEST_USER_ID, AsyncTestSession, TestSession, make_game

OWN = "sk-ant-own-SECRET-123"
PLATFORM = "sk-ant-platform-SECRET-999"


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setattr(config.settings, "encryption_key", Fernet.generate_key().decode())
    monkeypatch.setattr(config.settings, "anthropic_api_key", PLATFORM)
    monkeypatch.setattr(config.settings, "report_monthly_quota", 2)
    monkeypatch.setattr(report_router, "SessionLocal", TestSession)
    report_router._report_status.clear()
    yield
    report_router._report_status.clear()


@pytest.fixture()
def run_mock(monkeypatch):
    mock = AsyncMock()
    monkeypatch.setattr(report_router, "_run_report_generation", mock)
    return mock


@pytest.fixture()
def alerts(monkeypatch):
    mock = MagicMock()
    monkeypatch.setattr(report_router, "notify_error", mock)
    monkeypatch.setattr(rg, "notify_error", mock)
    return mock


def _msg(text, stop_reason="end_turn"):
    m = MagicMock()
    m.content = [MagicMock(text=text)]
    m.stop_reason = stop_reason
    return m


PRIO = json.dumps({"priorities": []})


def _api_error(code, message="nope"):
    req = httpx.Request("POST", "https://api.invalid")
    return anthropic.APIStatusError(message, response=httpx.Response(code, request=req), body=None)


def _client(*responses):
    c = MagicMock()
    c.messages.create = AsyncMock(side_effect=list(responses))
    return c


def _run_bg(db, client, api_key):
    make_game(db, id="lichess_ok1", user_id=TEST_USER_ID, platform="lichess", platform_id="ok1")
    with patch.object(rg.anthropic, "AsyncAnthropic", return_value=client) as ctor:
        asyncio.run(report_router._run_report_generation(TEST_USER_ID, "en", api_key))
    return ctor


def _uid(c):
    return c.get("/api/users/me").json()["id"]


def _save_key(c, key=OWN):
    r = c.patch("/api/users/me", json={"own_anthropic_api_key": key})
    assert r.status_code == 200, r.text


def _set_user(**fields):
    async def _go():
        async with AsyncTestSession() as s:
            u = (await s.execute(select(User).where(func.lower(User.email) == "a@test.com"))).scalar_one()
            for k, v in fields.items():
                setattr(u, k, v)
            await s.commit()

    asyncio.run(_go())


def _add_reports(db, uid, n, key_source):
    for _ in range(n):
        db.add(Report(user_id=uid, generated_at=datetime.utcnow(), games_count=1,
                      report_json="{}", report_text="r", key_source=key_source))
    db.commit()


def _usage(db):
    db.expire_all()
    return [(r.feature, r.key_source, r.ok) for r in db.query(AiUsage).order_by(AiUsage.id)]


# ── Which key, and the cap ───────────────────────────────────────────────────

@pytest.mark.parametrize("api_key,used_key,source", [(OWN, OWN, "own"), (None, PLATFORM, "platform")])
def test_background_uses_key_and_stamps_source(db, alerts, api_key, used_key, source):
    ctor = _run_bg(db, _client(_msg("Report."), _msg(PRIO)), api_key)
    assert ctor.call_args.kwargs["api_key"] == used_key
    assert db.query(Report).one().key_source == source
    assert report_router._report_status[TEST_USER_ID] == {"status": "done", "error": None}
    assert _usage(db) == [("report", source, True)]
    alerts.assert_not_called()


def test_own_key_run_needs_no_platform_key(db, alerts, monkeypatch):
    monkeypatch.setattr(config.settings, "anthropic_api_key", "")
    _run_bg(db, _client(_msg("Report."), _msg(PRIO)), OWN)
    assert report_router._report_status[TEST_USER_ID]["status"] == "done"


def test_saved_key_skips_cap_and_is_passed_to_the_task(verified_user_client, db, run_mock):
    uid = _uid(verified_user_client)
    _add_reports(db, uid, 2, "platform")
    _save_key(verified_user_client)
    r = verified_user_client.post("/api/report/generate", json={"locale": "hi"})
    assert r.json() == {"message": "Report generation started"}
    run_mock.assert_called_once_with(uid, "hi", OWN)


@pytest.mark.parametrize("premium", [False, True])
def test_no_key_is_still_capped(verified_user_client, db, run_mock, premium):
    if premium:
        _set_user(is_premium=True, premium_expires_at=None)
    _add_reports(db, _uid(verified_user_client), 2, "platform")
    r = verified_user_client.post("/api/report/generate")
    assert r.json()["quota_exceeded"] is True
    run_mock.assert_not_called()


def test_no_key_under_cap_passes_no_key(verified_user_client, run_mock):
    verified_user_client.post("/api/report/generate")
    run_mock.assert_called_once_with(_uid(verified_user_client), "en", None)


def test_own_key_reports_do_not_count_but_legacy_null_rows_do(verified_user_client, db):
    uid = _uid(verified_user_client)
    _add_reports(db, uid, 3, "own")
    _add_reports(db, uid, 1, None)
    _add_reports(db, uid, 1, "platform")
    assert verified_user_client.get("/api/report/quota").json() == {
        "used": 2, "limit": 2, "remaining": 0, "unlimited": False,
    }


def test_quota_for_own_key_user(verified_user_client):
    _save_key(verified_user_client)
    q = verified_user_client.get("/api/report/quota").json()
    assert q["unlimited"] is True and q["remaining"] is None


@pytest.mark.parametrize("break_with", ["other_key", "unset"])
def test_undecryptable_key_errors_without_any_model_call(
    verified_user_client, db, run_mock, alerts, monkeypatch, break_with
):
    _save_key(verified_user_client)
    new = Fernet.generate_key().decode() if break_with == "other_key" else ""
    monkeypatch.setattr(config.settings, "encryption_key", new)
    with patch.object(rg.anthropic, "AsyncAnthropic") as ctor:
        r = verified_user_client.post("/api/report/generate")
        assert r.status_code == 200
        st = verified_user_client.get("/api/report/status").json()
    assert st["status"] == "error" and st["code"] == "own_key"
    ctor.assert_not_called()
    run_mock.assert_not_called()
    assert _usage(db) == []
    # A missing ENCRYPTION_KEY is our fault and alerts; a stale token is not.
    assert alerts.called is (break_with == "unset")


# ── Failures ─────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("err", [
    _api_error(401), _api_error(402), _api_error(403), _api_error(429),
    _api_error(400, "Your Credit Balance is too low to access the Anthropic API."),
])
def test_own_key_failure_is_the_users_no_alert(db, alerts, err):
    _run_bg(db, _client(err), OWN)
    st = report_router._report_status[TEST_USER_ID]
    assert st["status"] == "error" and st["code"] == "own_key"
    alerts.assert_not_called()
    assert _usage(db) == [("report", "own", False)]


@pytest.mark.parametrize("err,api_key", [
    (_api_error(500), OWN),
    (_api_error(400, "max_tokens is too large"), OWN),
    (_api_error(401), None),
    (RuntimeError("boom"), OWN),
])
def test_other_failures_alert_without_code(db, alerts, err, api_key):
    _run_bg(db, _client(err), api_key)
    st = report_router._report_status[TEST_USER_ID]
    assert st == {"status": "error", "error": "Report generation failed. Please try again later."}
    alerts.assert_called_once()
    assert _usage(db) == [("report", "own" if api_key else "platform", False)]


def test_own_key_priorities_failure_keeps_prose_and_does_not_alert(db, alerts):
    _run_bg(db, _client(_msg("Report."), _api_error(429), _api_error(429)), OWN)
    assert db.query(Report).one().report_text == "Report."
    assert report_router._report_status[TEST_USER_ID]["status"] == "done"
    alerts.assert_not_called()


@pytest.mark.parametrize("responses", [
    [RuntimeError(f"leak {OWN}")],
    [_msg("Report."), RuntimeError(f"leak {OWN}"), RuntimeError(f"leak {OWN}")],
])
def test_key_never_appears_in_status_logs_or_alerts(db, alerts, caplog, responses):
    _run_bg(db, _client(*responses), OWN)
    assert alerts.called
    for text in (str(alerts.call_args_list), caplog.text, str(report_router._report_status)):
        assert OWN not in text


def test_usage_logging_failure_does_not_break_the_report(db, alerts, monkeypatch):
    monkeypatch.setattr("app.services.ai_usage.SessionLocal", MagicMock(side_effect=RuntimeError("db down")))
    _run_bg(db, _client(_msg("Report."), _msg(PRIO)), OWN)
    assert report_router._report_status[TEST_USER_ID]["status"] == "done"


# ── Position analyzer usage ──────────────────────────────────────────────────

RESULT = {"fen": "f", "confidence": "high", "notes": ""}


def _analyze(c, side_effect=None, media="image/png"):
    reader = AsyncMock(return_value=RESULT, side_effect=side_effect)
    with patch("app.routers.position.read_position_from_image", reader), \
         patch("app.routers.position.notify_error"):
        return c.post("/api/position/analyze", files={"image": ("b.png", io.BytesIO(b"x"), media)})


@pytest.mark.parametrize("own", [True, False])
def test_position_run_is_logged(verified_user_client, db, own):
    if own:
        _save_key(verified_user_client)
    else:
        _set_user(is_premium=True, premium_expires_at=datetime.utcnow() + timedelta(days=3))
    assert _analyze(verified_user_client).status_code == 200
    assert _usage(db) == [("position", "own" if own else "premium", True)]


@pytest.mark.parametrize("err,code", [(PositionReadError("illegal"), 422), (RuntimeError("x"), 502)])
def test_position_failure_is_logged(verified_user_client, db, err, code):
    _save_key(verified_user_client)
    assert _analyze(verified_user_client, err).status_code == code
    assert _usage(db) == [("position", "own", False)]


def test_position_calls_that_never_reach_the_model_are_not_logged(verified_user_client, db):
    assert _analyze(verified_user_client).status_code == 402
    _save_key(verified_user_client)
    _analyze(verified_user_client, PositionReadError("type"), media="image/bmp")
    assert _usage(db) == []


def test_usage_logging_failure_does_not_break_position(verified_user_client, monkeypatch):
    _save_key(verified_user_client)
    monkeypatch.setattr("app.services.ai_usage.SessionLocal", MagicMock(side_effect=RuntimeError("db down")))
    assert _analyze(verified_user_client).status_code == 200
