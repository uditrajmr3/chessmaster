"""ChessInt Wrapped contract. Mirrors frontend/src/lib/wrapped/types.ts field for field.

The server stores whatever the client computed, so every string that can end
up on a public page is validated here: no free text, no URLs, no markup.
"""

import re
from datetime import date as _date
from typing import Annotated, Literal, Optional
from zoneinfo import available_timezones

import chess
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

USERNAME_RE = r"^[A-Za-z0-9_-]{2,50}$"
# Letters/digits (ASCII + Latin-1 letters) and a few punctuation marks. No < > & = ; @ etc.
OPENING_RE = r"^[A-Za-z0-9\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF '\u2019\-,.:()/&+]{1,80}$"
SAN_RE = r"^(O-O(-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|([a-h]x)?[a-h][1-8](=[QRBN])?)[+#]?$"
CHESSCOM_REF_RE = r"^https://www\.chess\.com/game/(live|daily)/\d{1,15}$"
LICHESS_REF_RE = r"^[A-Za-z0-9]{8}$"
LINKISH_RE = re.compile(
    r"://|www\.|[A-Za-z0-9-]+\.(com|net|org|io|in|co|ru|xyz|app|dev|me|ly|gg)\b", re.IGNORECASE
)
ARCHIVE_RE = r"^\d{4}/(0[1-9]|1[0-2])$"

_DATE_MIN = _date(2025, 12, 31)
_DATE_MAX = _date(2026, 12, 31)
_TZS = available_timezones()

Platform = Literal["chesscom", "lichess"]
TimeClass = Literal["bullet", "blitz", "rapid", "classical", "daily"]
Band = Literal["midnight", "sunrise", "daylight", "primetime"]
Style = Literal["sacrificer", "grinder", "speedster", "fortress", "allrounder"]

_Str = StringConstraints(strip_whitespace=True)
Username = Annotated[str, _Str, StringConstraints(pattern=USERNAME_RE)]
Count = Annotated[int, Field(ge=0, le=100_000)]
Rating = Annotated[int, Field(ge=0, le=4000)]
Pct = Annotated[float, Field(ge=0, le=100)]


def _check_date(v: str) -> str:
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", v):
        raise ValueError("date must be ISO YYYY-MM-DD")
    try:
        d = _date.fromisoformat(v)
    except ValueError as e:
        raise ValueError("date must be ISO YYYY-MM-DD") from e
    if not (_DATE_MIN <= d <= _DATE_MAX):
        raise ValueError("date out of range")
    return v


def _check_fen(v: str) -> str:
    v = v.strip()
    if len(v) > 100:
        raise ValueError("fen too long")
    try:
        chess.Board(v)
    except ValueError as e:
        raise ValueError("invalid fen") from e
    return v


def _check_game_ref(v: str) -> str:
    v = v.strip()
    if not (re.fullmatch(CHESSCOM_REF_RE, v) or re.fullmatch(LICHESS_REF_RE, v)):
        raise ValueError("invalid gameRef")
    return v


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OpeningStat(_Strict):
    name: str
    games: Count
    winPct: Pct

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not re.fullmatch(OPENING_RE, v) or LINKISH_RE.search(v):
            raise ValueError("invalid opening name")
        return v


class Totals(_Strict):
    games: Count
    wins: Count
    losses: Count
    draws: Count
    perDay: Annotated[float, Field(ge=0, le=500)]


class Peak(_Strict):
    timeClass: TimeClass
    rating: Rating
    date: str

    _d = field_validator("date")(lambda cls, v: _check_date(v))


class Openings(_Strict):
    white: Optional[OpeningStat] = None
    black: Optional[OpeningStat] = None


class Clock(_Strict):
    band: Band
    afterMidnightPct: Pct
    bestHour: Annotated[int, Field(ge=0, le=23)]


class BestWin(_Strict):
    opponent: Username
    opponentRating: Rating
    ratingGap: Annotated[int, Field(ge=-4000, le=4000)]
    gameRef: str
    finalFen: str
    date: str

    _g = field_validator("gameRef")(lambda cls, v: _check_game_ref(v))
    _f = field_validator("finalFen")(lambda cls, v: _check_fen(v))
    _d = field_validator("date")(lambda cls, v: _check_date(v))


class Nemesis(_Strict):
    opponent: Username
    losses: Count


class Persona(_Strict):
    band: Band
    style: Style


class MoveOfYear(_Strict):
    kind: Literal["brilliant", "move"]
    gameRef: str
    ply: Annotated[int, Field(ge=0, le=1000)]
    san: str
    fenBefore: str
    opponent: Username
    opponentRating: Optional[Rating] = None
    date: str
    timeClass: TimeClass
    archive: Optional[str] = None

    _g = field_validator("gameRef")(lambda cls, v: _check_game_ref(v))
    _f = field_validator("fenBefore")(lambda cls, v: _check_fen(v))
    _d = field_validator("date")(lambda cls, v: _check_date(v))

    @field_validator("san")
    @classmethod
    def _san(cls, v: str) -> str:
        v = v.strip()
        if len(v) > 10 or not re.fullmatch(SAN_RE, v):
            raise ValueError("invalid san")
        return v

    @field_validator("archive")
    @classmethod
    def _archive(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not re.fullmatch(ARCHIVE_RE, v):
            raise ValueError("invalid archive")
        return v


class WrappedPayload(_Strict):
    v: Literal[1]
    platform: Platform
    username: Username
    year: Literal[2026]
    tz: Annotated[str, _Str, StringConstraints(max_length=64)]
    totals: Totals
    peak: Optional[Peak] = None
    streak: Count
    openings: Openings
    clock: Optional[Clock] = None
    bestWin: Optional[BestWin] = None
    nemesis: Optional[Nemesis] = None
    persona: Optional[Persona] = None
    move: Optional[MoveOfYear] = None

    @field_validator("tz")
    @classmethod
    def _tz(cls, v: str) -> str:
        if v not in _TZS:
            raise ValueError("unknown timezone")
        return v


class WrappedRecordOut(BaseModel):
    payload: WrappedPayload
    status: Literal["stats_only", "complete"]
    updated_at: str


class BlockIn(BaseModel):
    platform: Platform
    username: Username
    reason: Annotated[str, _Str, StringConstraints(max_length=200)] = ""
