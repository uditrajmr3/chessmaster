"""Server-side check of the Wrapped "move of the year".

The client claims a move from one of the user's own games. We re-fetch that
game from the platform's public API and confirm the user played and won it,
that the move at `ply` is theirs, and that the position matches. No engine
work happens here. Any failure (network, 429, oversize body, bad data)
returns False; this function never raises.
"""
from __future__ import annotations

import io
import asyncio
import json
import re
from typing import Optional

import chess
import chess.pgn
import httpx

from ..schemas_wrapped import USERNAME_RE, MoveOfYear

MAX_BYTES = 10 * 1024 * 1024
TIMEOUT = 10.0
_UA = "ChessInt/1.0 (+https://chessmaster.cyou)"
_ARCHIVE_RE = re.compile(r"^\d{4}/(0[1-9]|1[0-2])$")
_LICHESS_ID_RE = re.compile(r"^[A-Za-z0-9]{8}$")


async def _fetch(client: httpx.AsyncClient, url: str, accept: str) -> Optional[bytes]:
    headers = {"User-Agent": _UA, "Accept": accept}
    async with client.stream("GET", url, headers=headers, timeout=TIMEOUT) as resp:
        if resp.status_code != 200:
            return None
        buf = bytearray()
        async for chunk in resp.aiter_bytes():
            buf.extend(chunk)
            if len(buf) > MAX_BYTES:
                return None
        return bytes(buf)


def _fen4(fen: str) -> list[str]:
    return fen.split()[:4]


def _check_game(pgn_text: str, username: str, move: MoveOfYear) -> bool:
    game = chess.pgn.read_game(io.StringIO(pgn_text))
    if game is None:
        return False
    white = game.headers.get("White", "").lower()
    black = game.headers.get("Black", "").lower()
    result = game.headers.get("Result", "")
    if username == white:
        user_white = True
    elif username == black:
        user_white = False
    else:
        return False
    if result != ("1-0" if user_white else "0-1"):
        return False
    # White plays even plies (0-based), black odd.
    if (move.ply % 2 == 0) != user_white:
        return False
    board = game.board()
    for ply, played in enumerate(game.mainline_moves()):
        if ply == move.ply:
            if _fen4(board.fen()) != _fen4(move.fenBefore):
                return False
            return board.san(played) == move.san
        board.push(played)
    return False


async def _verify(platform: str, username: str, move: MoveOfYear, client: httpx.AsyncClient) -> bool:
    user = username.strip().lower()
    if not re.fullmatch(USERNAME_RE, user):
        return False
    if platform == "lichess":
        if not _LICHESS_ID_RE.fullmatch(move.gameRef):
            return False
        raw = await _fetch(client, f"https://lichess.org/game/export/{move.gameRef}",
                           "application/x-chess-pgn")
        if raw is None:
            return False
        return _check_game(raw.decode("utf-8", "replace"), user, move)
    if platform == "chesscom":
        if not move.archive or not _ARCHIVE_RE.fullmatch(move.archive):
            return False
        raw = await _fetch(client, f"https://api.chess.com/pub/player/{user}/games/{move.archive}",
                           "application/json")
        if raw is None:
            return False
        games = json.loads(raw).get("games")
        if not isinstance(games, list):
            return False
        for g in games:
            if isinstance(g, dict) and g.get("url") == move.gameRef:
                pgn = g.get("pgn")
                return isinstance(pgn, str) and _check_game(pgn, user, move)
        return False
    return False


async def verify_move(
    platform: str,
    username: str,
    move: MoveOfYear,
    client: httpx.AsyncClient | None = None,
) -> bool:
    own = client is None
    if own:
        client = httpx.AsyncClient(follow_redirects=False)
    try:
        async with asyncio.timeout(TIMEOUT):
            return await _verify(platform, username, move, client)
    except Exception:
        return False
    finally:
        if own:
            await client.aclose()
