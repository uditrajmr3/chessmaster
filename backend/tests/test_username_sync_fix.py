"""Chess.com mixed-case 301 redirect, 404 handling in sync, and username validation."""
import asyncio
import types

import httpx
import pytest
from pydantic import ValidationError

from app.auth.schemas import UserCreate, UserUpdate
from app.services import sync_service
from app.services.chesscom_client import ChessComClient
from app.services.sync_service import SyncService

REAL_ASYNC_CLIENT = httpx.AsyncClient


def _patch_transport(monkeypatch, handler):
    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return REAL_ASYNC_CLIENT(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", factory)


class TestChessComRedirects:
    def test_username_lowercased_in_url(self, monkeypatch):
        seen = []

        def handler(request):
            seen.append(request.url.path)
            return httpx.Response(200, json={"archives": []})

        _patch_transport(monkeypatch, handler)
        asyncio.run(ChessComClient().fetch_games("Giacomo168"))
        assert seen == ["/pub/player/giacomo168/games/archives"]

    def test_mixed_case_301_is_followed(self, monkeypatch):
        """api.chess.com 301s mixed-case names; the client must survive it."""
        def handler(request):
            if request.url.path != request.url.path.lower():
                return httpx.Response(301, headers={"Location": str(request.url).lower()})
            return httpx.Response(200, json={"archives": []})

        _patch_transport(monkeypatch, handler)
        client = ChessComClient()
        # Bypass the lowercasing to prove follow_redirects alone is enough.
        async def raw():
            async with client._client() as c:
                r = await c.get(f"{client.BASE}/player/Zenpawnn/games/archives")
                r.raise_for_status()
                return r.json()

        assert asyncio.run(raw()) == {"archives": []}

    @pytest.mark.parametrize("method,args", [("get_archives", ("Zenpawnn",)),
                                             ("get_stats", ("Zenpawnn",)),
                                             ("get_player", ("Zenpawnn",))])
    def test_other_calls_lowercase(self, monkeypatch, method, args):
        seen = []

        def handler(request):
            seen.append(request.url.path)
            return httpx.Response(200, json={})

        _patch_transport(monkeypatch, handler)
        asyncio.run(getattr(ChessComClient(), method)(*args))
        assert all(p == p.lower() for p in seen) and seen


def _status_error(code):
    req = httpx.Request("GET", "https://example.test/x")
    return httpx.HTTPStatusError("boom", request=req, response=httpx.Response(code, request=req))


class _FakeSession:
    def query(self, *a, **k):
        return self

    def filter_by(self, **k):
        return self

    def first(self):
        return types.SimpleNamespace()  # existing SyncState: skip creation

    def add(self, *a):
        pass

    def commit(self):
        pass

    def close(self):
        pass


@pytest.fixture
def svc(monkeypatch):
    alerts = []
    monkeypatch.setattr(sync_service, "SessionLocal", lambda: _FakeSession())
    monkeypatch.setattr(sync_service, "notify_error", lambda *a, **k: alerts.append(a))
    s = SyncService()
    s.alerts = alerts
    return s


def _boom(exc):
    async def f(username):
        raise exc
    return f


class TestSyncErrors:
    def test_chesscom_404_friendly_no_alert(self, svc, caplog):
        svc.chesscom.fetch_games = _boom(_status_error(404))
        status = {}
        with caplog.at_level("WARNING"):
            asyncio.run(svc.sync_all("u1", None, "danisugmaii", status))
        assert status["user_errors"] == [
            "Chess.com user 'danisugmaii' not found. Check your username in Settings."
        ]
        assert svc.alerts == []
        assert "Chess.com sync failed" in caplog.text

    def test_lichess_404_friendly_no_alert(self, svc, caplog):
        svc.lichess.fetch_games = _boom(_status_error(404))
        status = {}
        with caplog.at_level("WARNING"):
            asyncio.run(svc.sync_all("u1", "someone", None, status))
        assert status["user_errors"] == [
            "Lichess user 'someone' not found. Check your username in Settings."
        ]
        assert svc.alerts == []
        assert "Lichess sync failed" in caplog.text

    @pytest.mark.parametrize("exc", [_status_error(500), _status_error(301), RuntimeError("x")])
    def test_other_errors_still_notify(self, svc, caplog, exc):
        svc.chesscom.fetch_games = _boom(exc)
        svc.lichess.fetch_games = _boom(exc)
        status = {}
        with caplog.at_level("WARNING"):
            asyncio.run(svc.sync_all("u1", "a", "bbb", status))
        assert len(svc.alerts) == 2
        assert "user_errors" not in status
        assert "sync failed" in caplog.text


class TestUsernameValidation:
    @pytest.mark.parametrize("model,extra", [(UserUpdate, {}),
                                             (UserCreate, {"email": "a@b.co", "password": "x" * 12})])
    def test_accept_and_normalise(self, model, extra):
        m = model(chesscom_username="  Giacomo168 ",
                  lichess_username="https://lichess.org/@/Some_User", **extra)
        assert m.chesscom_username == "Giacomo168"
        assert m.lichess_username == "Some_User"

    @pytest.mark.parametrize("raw", ["https://www.chess.com/member/eliya444",
                                     "http://chess.com/member/eliya444/",
                                     "www.chess.com/member/eliya444?x=1",
                                     "https://www.chess.com/players/eliya444"])
    def test_chesscom_url_reduced(self, raw):
        assert UserUpdate(chesscom_username=raw).chesscom_username == "eliya444"

    def test_lichess_url_forms(self):
        assert UserUpdate(lichess_username="https://lichess.org/@/Foo-1/").lichess_username == "Foo-1"
        assert UserUpdate(lichess_username="lichess.org/@/bar").lichess_username == "bar"

    def test_blank_and_none_pass(self):
        assert UserUpdate(chesscom_username="").chesscom_username == ""
        assert UserUpdate(chesscom_username="   ").chesscom_username == ""
        assert UserUpdate().chesscom_username is None

    @pytest.mark.parametrize("field,raw", [
        ("lichess_username", "someone@gmail.com"),
        ("chesscom_username", "someone@gmail.com"),
        ("chesscom_username", "john smith"),
        ("lichess_username", "john smith"),
        ("chesscom_username", "ab"),            # too short for chess.com
        ("chesscom_username", "a" * 26),
        ("lichess_username", "a"),
        ("lichess_username", "a" * 31),
        ("chesscom_username", "bad.name!"),
        ("chesscom_username", "@nobody"),
        ("chesscom_username", "https://example.com/member/abc"),
    ])
    def test_reject(self, field, raw):
        with pytest.raises(ValidationError) as ei:
            UserUpdate(**{field: raw})
        assert "username" in str(ei.value).lower()

    def test_lichess_two_chars_ok(self):
        assert UserUpdate(lichess_username="ab").lichess_username == "ab"
