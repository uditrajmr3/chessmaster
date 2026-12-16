"""Wrapped contract: payload validation and the result table's uniqueness."""

import copy

import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

from app.models import WrappedBlock, WrappedResult
from app.schemas_wrapped import USERNAME_RE, BlockIn, WrappedPayload, WrappedRecordOut

FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1"

VALID = {
    "v": 1,
    "platform": "chesscom",
    "username": "Hikaru",
    "year": 2026,
    "tz": "Asia/Kolkata",
    "totals": {"games": 300, "wins": 150, "losses": 120, "draws": 30, "perDay": 2},
    "peak": {"timeClass": "blitz", "rating": 1800, "date": "2026-05-04"},
    "streak": 7,
    "openings": {
        "white": {"name": "Réti Opening: King's Indian Attack", "games": 40, "winPct": 55},
        "black": None,
    },
    "clock": {"band": "midnight", "afterMidnightPct": 12, "bestHour": 23},
    "bestWin": {
        "opponent": "some_rival-9",
        "opponentRating": 2100,
        "ratingGap": 250,
        "gameRef": "https://www.chess.com/game/live/123456789",
        "finalFen": FEN,
        "date": "2026-03-01",
    },
    "nemesis": {"opponent": "nemesis1", "losses": 9},
    "persona": {"band": "midnight", "style": "grinder"},
    "move": {
        "kind": "brilliant",
        "gameRef": "abcd1234",
        "ply": 20,
        "san": "Nxe5+",
        "fenBefore": FEN,
        "opponent": "rival",
        "opponentRating": None,
        "date": "2026-02-02",
        "timeClass": "rapid",
        "archive": None,
    },
}


def make(**changes):
    d = copy.deepcopy(VALID)
    for path, val in changes.items():
        keys = path.split("__")
        t = d
        for k in keys[:-1]:
            t = t[k]
        t[keys[-1]] = val
    return d


def test_payload_roundtrip():
    p = WrappedPayload.model_validate(VALID)
    assert p.username == "Hikaru"
    assert p.model_dump(mode="json") == VALID
    assert USERNAME_RE == r"^[A-Za-z0-9_-]{2,50}$"
    WrappedRecordOut(payload=p, status="stats_only", updated_at="2026-12-15T00:00:00Z")
    BlockIn(platform="lichess", username="abc", reason="request")


def test_payload_rejects_out_of_bounds():
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(totals__perDay=501))
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(bestWin__opponentRating=5000))
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(clock__bestHour=24))
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(clock__afterMidnightPct=101))


def test_payload_caps_strings():
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(openings__white={"name": "A" * 81, "games": 1, "winPct": 1}))
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(username="u" * 51))


def test_payload_rejects_html_and_links():
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(
            make(openings__white={"name": "<a href=x>win</a>", "games": 1, "winPct": 1})
        )
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(bestWin__opponent="evil.com/x"))
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(nemesis__opponent="a b"))


@pytest.mark.parametrize(
    "change",
    [
        {"bestWin__finalFen": "not a fen"},
        {"move__fenBefore": "8/8/8 w - - 0 1"},
        {"move__san": "Zz9"},
        {"move__san": "<script>"},
        {"tz": "Mars/Olympus"},
        {"bestWin__gameRef": "https://evil.com/game/live/1"},
        {"move__gameRef": "toolongid1"},
        {"move__archive": "2026/13"},
        {"peak__date": "2027-02-01"},
        {"bestWin__date": "2025-12-30"},
        {"bestWin__date": "not-a-date"},
        {"bestWin__date": "2026-W10-1"},
        {"bestWin__date": "20260301"},
    ],
)
def test_payload_rejects_bad_fen_san_tz_gameref(change):
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(**change))


def test_unique_result_per_user_year(db):
    def row():
        return WrappedResult(
            platform="lichess", username_lc="abc", year=2026,
            payload={}, tz="UTC", status="stats_only", creator_ip_hash="h",
        )

    db.add(row())
    db.commit()
    db.add(row())
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_unique_block_per_user(db):
    db.add(WrappedBlock(platform="lichess", username_lc="abc", reason="x"))
    db.commit()
    db.add(WrappedBlock(platform="lichess", username_lc="abc", reason="y"))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_opening_names_real_world_and_injection():
    ok = make(openings__white={"name": "King\u2019s Indian Attack & Co + 1", "games": 1, "winPct": 1})
    assert WrappedPayload.model_validate(ok).openings.white.name.startswith("King\u2019s")
    for bad in ["<a href=x>", 'say "hi"', "a=b", "x;y"]:
        with pytest.raises(ValidationError):
            WrappedPayload.model_validate(
                make(openings__white={"name": bad, "games": 1, "winPct": 1})
            )


@pytest.mark.parametrize("bad", ["https://evil.com", "www.evil.com", "evil.com/x", "EVIL.COM"])
def test_opening_rejects_link_shaped(bad):
    with pytest.raises(ValidationError):
        WrappedPayload.model_validate(make(openings__white={"name": bad, "games": 1, "winPct": 1}))


@pytest.mark.parametrize(
    "good", ["Sicilian Defense: Najdorf Variation, 6.Bg5", "King\u2019s Indian Attack"]
)
def test_opening_accepts_real_names(good):
    WrappedPayload.model_validate(make(openings__white={"name": good, "games": 1, "winPct": 1}))
