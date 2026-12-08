"""Tests for the read-only insta_export script."""

import json
import uuid

import pytest

from app.auth.models import User
from app.models import Game, MoveAnalysis
from app.scripts import insta_export
from app.scripts.insta_export import export
from tests.conftest import make_game, make_move_analysis

ALICE = "alice.secret@example.com"
BOB = "bob.secret@example.com"
CAROL = "carol.secret@example.com"
TEST_KEY = "k" * 32


def _set_key(monkeypatch, key=TEST_KEY):
    monkeypatch.setenv("INSTA_EXPORT_KEY", key)


def _user(db, email):
    u = User(id=uuid.uuid4(), email=email, hashed_password="x", is_active=True,
             is_superuser=False, is_verified=True)
    db.add(u)
    db.commit()
    return u


def _seed(db):
    alice, bob, carol = _user(db, ALICE), _user(db, BOB), _user(db, CAROL)
    make_game(db, id="chesscom_AAA111", user_id=alice.id, platform_id="AAA111",
              player_rating=1537, opponent_rating=1499, result="loss")
    make_game(db, id="chesscom_BBB222", user_id=bob.id, platform_id="BBB222")
    make_game(db, id="chesscom_CCC333", user_id=carol.id, platform_id="CCC333")
    # alice: blunder, big swing on 'good', quiet good move, mate-eval swing
    make_move_analysis(db, game_id="chesscom_AAA111", move_number=0,
                       classification="blunder", eval_before=150, eval_after=-50,
                       game_phase="middlegame", time_remaining=20.0,
                       tactical_motifs=["fork"])
    make_move_analysis(db, game_id="chesscom_AAA111", move_number=2,
                       classification="good", eval_before=400, eval_after=50,
                       time_remaining=300.0)
    make_move_analysis(db, game_id="chesscom_AAA111", move_number=4,
                       classification="good", eval_before=40, eval_after=30)
    make_move_analysis(db, game_id="chesscom_AAA111", move_number=6,
                       classification="inaccuracy", eval_before=100000, eval_after=-100000)
    make_move_analysis(db, game_id="chesscom_AAA111", move_number=8, is_player_move=0,
                       classification="blunder")
    # bob and carol
    make_move_analysis(db, game_id="chesscom_BBB222", move_number=0, classification="mistake")
    make_move_analysis(db, game_id="chesscom_CCC333", move_number=0, classification="blunder")
    return alice, bob, carol


def test_allow_list_enforced(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    out = export(db, [ALICE, BOB])
    assert out["accounts"] == 2
    assert out["summary"]["total_games"] == 2
    assert {m["account"] for m in out["moments"]} == {"A1", "A2"}
    # carol excluded: her blunder is not in output
    # carol's blunder (a third account) must not appear
    assert out["summary"]["moments_by_classification"].get("blunder") == 1
    assert out["summary"]["moments_by_classification"].get("mistake") == 1
    assert out["summary"]["games_by_account"] == {"A1": 1, "A2": 1}


def test_swing_filter_and_candidates(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    out = export(db, [ALICE], min_swing=300)
    ids = {m["swing_cp"] for m in out["moments"]}
    # blunder (200), good w/ swing 350 (>=300), mate-capped inaccuracy (2000);
    # quiet good move (10) and opponent move are excluded
    assert len(out["moments"]) == 3
    assert 10.0 not in ids
    assert 2000.0 in ids  # +-100000 capped to +-1000
    low = export(db, [ALICE], min_swing=100)
    assert len(low["moments"]) == 3
    high = export(db, [ALICE], min_swing=5000)
    assert len(high["moments"]) == 1  # only the blunder (classification)


def test_anonymised(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    blob = json.dumps(export(db, [ALICE, BOB, CAROL]))
    for s in ("alice", "bob", "carol", "example.com", "csense2653", '"opponent"',
              "AAA111", "BBB222", "CCC333", "chesscom", "2025", "[Event"):
        assert s not in blob, s


def test_moment_fields_and_buckets(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    out = export(db, [ALICE])
    blunder = next(m for m in out["moments"] if m["classification"] == "blunder")
    assert len(blunder["id"]) == 12
    assert blunder["player_rating_bucket"] == 1500
    assert blunder["opponent_rating_bucket"] == 1400
    assert blunder["result"] == "loss"
    assert blunder["side_to_move"] == "black"
    assert blunder["piece_count"] == 32
    assert blunder["tactical_motifs"] == ["fork"]
    assert blunder["move_played_san"] == "e4"
    assert out["summary"]["blunders_by_phase"]["A1"] == {"middlegame": 1}
    assert out["summary"]["blunders_by_time_remaining"]["A1"]["<30s"] == 1
    assert out["summary"]["moments_by_motif"] == {"fork": 1}


def test_export_writes_nothing(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    before = (db.query(Game).count(), db.query(MoveAnalysis).count(), db.query(User).count())
    export(db, [ALICE])
    assert not db.dirty and not db.new and not db.deleted
    assert before == (db.query(Game).count(), db.query(MoveAnalysis).count(), db.query(User).count())


def test_refuses_without_emails(db, monkeypatch):
    _set_key(monkeypatch)
    with pytest.raises(ValueError):
        export(db, [])
    with pytest.raises(ValueError):
        export(db, ["  ", ""])
    with pytest.raises(SystemExit):
        insta_export.main([])
    with pytest.raises(SystemExit):
        insta_export.main(["--emails", " , "])


@pytest.mark.parametrize("key", [None, "", "short-key-15chr"])
def test_refuses_without_key(db, monkeypatch, key):
    monkeypatch.delenv("INSTA_EXPORT_KEY", raising=False)
    if key is not None:
        monkeypatch.setenv("INSTA_EXPORT_KEY", key)
    _seed(db)
    with pytest.raises(ValueError, match="INSTA_EXPORT_KEY"):
        export(db, [ALICE])
    with pytest.raises(SystemExit):
        insta_export.main(["--emails", ALICE])


def test_moment_id_stable_per_key_and_keyed(db, monkeypatch):
    _set_key(monkeypatch, TEST_KEY)
    _seed(db)
    first = [m["id"] for m in export(db, [ALICE])["moments"]]
    again = [m["id"] for m in export(db, [ALICE])["moments"]]
    assert first == again

    _set_key(monkeypatch, "z" * 32)
    other = [m["id"] for m in export(db, [ALICE])["moments"]]
    assert other != first
