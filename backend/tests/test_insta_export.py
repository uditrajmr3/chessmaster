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
    for s in ("alice", "bob", "carol", "example.com", "csense2653",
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


# ───────────── v2: game context, openings, label samples ─────────────


def _blob_no_ts(out):
    out = dict(out)
    out.pop("generated_at")  # run timestamp is intentionally present
    return json.dumps(out)


def test_game_key_stable_and_not_raw(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    a = export(db, [ALICE])
    b = export(db, [ALICE])
    keys = {m["game_key"] for m in a["moments"]}
    assert len(keys) == 1
    key = keys.pop()
    assert len(key) == 12 and "AAA111" not in key and "chesscom" not in key
    assert key == b["moments"][0]["game_key"] == a["games"][0]["game_key"]
    _set_key(monkeypatch, "z" * 32)
    assert export(db, [ALICE])["games"][0]["game_key"] != key
    # moment id formula unchanged: hmac(key, "game_id:ply")[:12]
    import hashlib, hmac
    _set_key(monkeypatch)
    m = export(db, [ALICE])["moments"][0]
    want = hmac.new(TEST_KEY.encode(), f"chesscom_AAA111:{m['ply']}".encode(), hashlib.sha256).hexdigest()[:12]
    assert m["id"] == want


def test_next_prev_shape_and_pov(db, monkeypatch):
    _set_key(monkeypatch)
    alice = _user(db, ALICE)
    make_game(db, id="chesscom_P1", user_id=alice.id, platform_id="P1", player_color="black")
    for ply in range(0, 10):
        make_move_analysis(
            db, game_id="chesscom_P1", move_number=ply,
            is_player_move=ply % 2, classification="blunder" if ply == 5 else "book",
            eval_before=100 + ply, eval_after=-200 - ply if ply == 5 else 100 + ply,
        )
    out = export(db, [ALICE])
    m = next(x for x in out["moments"] if x["ply"] == 5)
    assert m["player_color"] == "black" and m["opening_eco"] == "B12"
    assert m["opening_name"] == "Caro-Kann Defense"
    assert [p["ply"] for p in m["prev"]] == [3, 4]
    assert [p["ply"] for p in m["next"]] == [6, 7, 8, 9]  # capped by game end
    assert set(m["next"][0]) == {"ply", "san", "by", "eval_after_pov"}
    assert [p["by"] for p in m["next"]] == ["opponent", "player", "opponent", "player"]
    # stored evals are already player POV for ALL rows: emitted unchanged (opponent included)
    assert m["next"][0]["eval_after_pov"] == 106
    assert m["prev"][1]["eval_after_pov"] == 104
    assert m["eval_after"] == -205


def test_next_capped_at_six(db, monkeypatch):
    _set_key(monkeypatch)
    alice = _user(db, ALICE)
    make_game(db, id="chesscom_P2", user_id=alice.id, platform_id="P2")
    for ply in range(0, 20):
        make_move_analysis(db, game_id="chesscom_P2", move_number=ply,
                           classification="blunder" if ply == 4 else "book")
    m = next(x for x in export(db, [ALICE])["moments"] if x["ply"] == 4)
    assert len(m["next"]) == 6 and len(m["prev"]) == 2


def test_games_list_fields_and_no_forbidden(db, monkeypatch):
    _set_key(monkeypatch)
    _seed(db)
    out = export(db, [ALICE, BOB, CAROL])
    assert len(out["games"]) == 3
    assert set(out["games"][0]) == {
        "game_key", "account", "result", "opening_eco", "opening_name", "time_class",
        "player_color", "num_moves", "player_rating_bucket", "opponent_rating_bucket",
    }
    g = next(x for x in out["games"] if x["account"] == "A1")
    assert g["player_rating_bucket"] == 1500 and g["num_moves"] == 30
    assert len(export(db, [ALICE])["games"]) == 1


def test_great_excluded_by_default(db, monkeypatch):
    _set_key(monkeypatch)
    alice = _user(db, ALICE)
    make_game(db, id="chesscom_G1", user_id=alice.id, platform_id="G1")
    make_move_analysis(db, game_id="chesscom_G1", move_number=0, classification="great")
    make_move_analysis(db, game_id="chesscom_G1", move_number=2, classification="brilliant")
    default = export(db, [ALICE])
    assert [m["classification"] for m in default["moments"]] == ["brilliant"]
    incl = export(db, [ALICE], include_great=True)
    assert {m["classification"] for m in incl["moments"]} == {"great", "brilliant"}
    assert default["summary"]["label_totals"]["great"] == 1  # still counted


def test_label_samples_capped_deterministic_and_totals(db, monkeypatch):
    _set_key(monkeypatch)
    alice = _user(db, ALICE)
    make_game(db, id="chesscom_S1", user_id=alice.id, platform_id="S1")
    for ply in range(0, 100, 2):
        make_move_analysis(db, game_id="chesscom_S1", move_number=ply, classification="good")
    make_move_analysis(db, game_id="chesscom_S1", move_number=100, classification="book")
    make_move_analysis(db, game_id="chesscom_S1", move_number=101, is_player_move=0,
                       classification="book")
    out = export(db, [ALICE])
    s = out["label_samples"]
    assert set(s) == {"brilliant", "good", "book", "inaccuracy"}
    assert len(s["good"]) == 40 and len(s["book"]) == 1 and s["brilliant"] == []
    ids = [m["id"] for m in s["good"]]
    assert ids == sorted(ids)
    assert ids == [m["id"] for m in export(db, [ALICE])["label_samples"]["good"]]
    t = out["summary"]["label_totals"]
    assert set(t) == {"brilliant", "great", "good", "book", "inaccuracy", "mistake", "blunder"}
    assert t["good"] == 50 and t["book"] == 1  # player moves only


def test_leak_scan_whole_json(db, monkeypatch):
    import re
    _set_key(monkeypatch)
    _seed(db)
    blob = _blob_no_ts(export(db, [ALICE, BOB, CAROL]))
    for s in ("alice", "bob", "carol", "example.com", "csense2653",
              "AAA111", "BBB222", "CCC333", "chesscom", "[Event", "platform_id",
              "pgn", "username", "email"):
        assert s not in blob, s
    assert not re.search(r"[\w.]+@[\w.]+", blob)
    assert not re.search(r"\d{4}-\d{2}-\d{2}", blob)
