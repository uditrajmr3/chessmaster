import asyncio
import json
from pathlib import Path

import httpx
import pytest

pytestmark = pytest.mark.asyncio

from app.schemas_wrapped import MoveOfYear
from app.services.wrapped_verify import verify_move

FX = Path(__file__).parent / "fixtures" / "wrapped"
FEN = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"


def mv(**kw):
    base = dict(kind="move", gameRef="abcd1234", ply=6, san="Qxf7#", fenBefore=FEN,
                opponent="BobBlack", opponentRating=1480, date="2026-03-05",
                timeClass="blitz", archive=None)
    base.update(kw)
    return MoveOfYear(**base)


def cc(**kw):
    base = dict(gameRef="https://www.chess.com/game/live/111111111", archive="2026/03")
    base.update(kw)
    return mv(**base)


def client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def lichess_handler(text=None, status=200):
    body = text if text is not None else (FX / "lichess_game.pgn").read_text()

    def h(req):
        assert req.url.host == "lichess.org"
        assert req.headers["accept"] == "application/x-chess-pgn"
        return httpx.Response(status, text=body)
    return h


async def test_lichess_valid_move_true():
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "alice_w", mv(), c) is True


async def test_wrong_san_false():
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "Alice_W", mv(san="Qxf7"), c) is False


async def test_wrong_ply_false():
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "Alice_W", mv(ply=4), c) is False
        assert await verify_move("lichess", "Alice_W", mv(ply=99), c) is False


async def test_wrong_fen_false():
    fen = FEN.replace("RNB1K1NR", "RNB1K2R")
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "Alice_W", mv(fenBefore=fen), c) is False


async def test_user_lost_false():
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "BobBlack", mv(ply=5, san="Nf6"), c) is False


async def test_opponents_move_false():
    # ply 5 (Nf6) is black's move; user Alice_W is white
    board_fen = "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3"
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "Alice_W", mv(ply=5, san="Nf6", fenBefore=board_fen), c) is False


async def test_not_a_player_false():
    async with client(lichess_handler()) as c:
        assert await verify_move("lichess", "someone_else", mv(), c) is False


async def test_chesscom_match_by_url_true():
    data = (FX / "chesscom_month.json").read_text()

    def h(req):
        assert str(req.url) == "https://api.chess.com/pub/player/alice_w/games/2026/03"
        assert req.headers["user-agent"]
        return httpx.Response(200, text=data)
    async with client(h) as c:
        assert await verify_move("chesscom", "Alice_W", cc(), c) is True


async def test_chesscom_url_not_found_false():
    data = (FX / "chesscom_month.json").read_text()
    async with client(lambda r: httpx.Response(200, text=data)) as c:
        assert await verify_move("chesscom", "Alice_W",
                                 cc(gameRef="https://www.chess.com/game/live/333333333"), c) is False


async def test_chesscom_requires_archive():
    async with client(lambda r: pytest.fail("no fetch")) as c:
        assert await verify_move("chesscom", "Alice_W", cc(archive=None), c) is False


async def test_timeout_false():
    def h(req):
        raise httpx.ReadTimeout("slow")
    async with client(h) as c:
        assert await verify_move("lichess", "Alice_W", mv(), c) is False


async def test_oversize_body_false():
    # A valid, otherwise-verifiable PGN padded past the 10 MB cap by a comment.
    pgn = (FX / "lichess_game.pgn").read_text().replace("1. e4 e5", "1. e4 {" + "x" * (11 * 1024 * 1024) + "} e5")
    data = pgn.encode()

    class Big(httpx.AsyncByteStream):
        async def __aiter__(self):
            for k in range(0, len(data), 1024 * 1024):
                yield data[k:k + 1024 * 1024]

    async with client(lambda r: httpx.Response(200, stream=Big())) as c:
        assert await verify_move("lichess", "Alice_W", mv(), c) is False


async def test_429_false():
    async with client(lichess_handler(status=429)) as c:
        assert await verify_move("lichess", "Alice_W", mv(), c) is False


async def test_garbage_json_false():
    async with client(lambda r: httpx.Response(200, text="not json")) as c:
        assert await verify_move("chesscom", "Alice_W", cc(), c) is False


async def test_unknown_platform_false():
    assert await verify_move("other", "Alice_W", mv()) is False


async def test_black_user_win_true():
    pgn = (
        '[White "Zed"]\n[Black "Alice_W"]\n[Result "0-1"]\n\n'
        "1. f3 e5 2. g4 Qh4# 0-1\n"
    )
    fen = "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2"
    async with client(lichess_handler(text=pgn)) as c:
        assert await verify_move("lichess", "alice_w", mv(ply=3, san="Qh4#", fenBefore=fen), c) is True


async def test_lichess_id_trailing_newline_false():
    bad = mv().model_copy(update={"gameRef": "abcd1234\n"})  # bypasses model validators
    async with client(lambda r: pytest.fail("no fetch")) as c:
        assert await verify_move("lichess", "Alice_W", bad, c) is False


async def test_redirect_false():
    def h(req):
        return httpx.Response(302, headers={"location": "https://evil.example/x"})
    async with client(h) as c:
        assert await verify_move("lichess", "Alice_W", mv(), c) is False


async def test_slow_drip_total_deadline_false(monkeypatch):
    from app.services import wrapped_verify
    monkeypatch.setattr(wrapped_verify, "TIMEOUT", 0.2)
    data = (FX / "lichess_game.pgn").read_bytes()

    class Drip(httpx.AsyncByteStream):
        async def __aiter__(self):
            for k in range(0, len(data), 40):
                await asyncio.sleep(0.05)
                yield data[k:k + 40]

    async with client(lambda r: httpx.Response(200, stream=Drip())) as c:
        assert await verify_move("lichess", "Alice_W", mv(), c) is False
