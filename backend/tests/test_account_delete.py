"""Self-serve account deletion."""

from datetime import datetime

from app.auth.models import User
from app.models import AiUsage, AnalysisJob, Feedback, Game, MoveAnalysis, Payment, PuzzleProgress, Report, SyncState

from .conftest import make_game, make_move_analysis

PW = "pw12345678"
URL = "/api/users/me/account"


def _seed(verified_user_client, db):
    """Sync `db` is a separate in-memory DB from the async one (see
    test_payments), so seed a users row + data under the same id."""
    me = verified_user_client.get("/api/users/me").json()
    uid = me["id"]
    db.add(User(id=uid, email=me["email"], hashed_password="x", is_active=True, is_verified=True))
    db.commit()
    other = "00000000-0000-0000-0000-0000000000ff"
    db.add(User(id=other, email="o@test.com", hashed_password="x", is_active=True, is_verified=True))
    db.commit()
    make_game(db, id="mine", user_id=uid, platform_id="mine")
    make_move_analysis(db, game_id="mine", move_number=1)
    make_game(db, id="theirs", user_id=other, platform_id="theirs")
    make_move_analysis(db, game_id="theirs", move_number=1)
    db.add(AnalysisJob(user_id=uid, game_id="mine", status="done"))
    db.add(SyncState(user_id=uid, platform="lichess"))
    db.add(Report(user_id=uid, games_count=1, report_json="{}", report_text="r"))
    db.add(PuzzleProgress(user_id=uid, move_analysis_id=1))
    db.add(AiUsage(user_id=uid, feature="report", key_source="own", ok=True))
    db.add(AiUsage(user_id=other, feature="report", key_source="own", ok=True))
    for owner in (uid, other):
        db.add(Feedback(user_id=owner, kind="like", message="hello", locale="en",
                        can_contact=False))
    db.add(Payment(user_id=uid, razorpay_order_id="order_x", amount_paise=14900,
                   currency="INR", status="paid", created_at=datetime.utcnow()))
    db.commit()
    return uid


def test_requires_auth(client):
    assert client.request("DELETE", URL, json={"password": PW}).status_code == 401


def test_wrong_password_400_and_nothing_deleted(verified_user_client, db):
    uid = _seed(verified_user_client, db)
    r = verified_user_client.request("DELETE", URL, json={"password": "nope"})
    assert r.status_code == 400
    assert db.query(Game).filter(Game.user_id == uid).count() == 1
    assert db.query(User).filter(User.id == uid).count() == 1


def test_deletes_everything_and_anonymises_payments(verified_user_client, db):
    uid = _seed(verified_user_client, db)
    r = verified_user_client.request("DELETE", URL, json={"password": PW})
    assert r.status_code == 204, r.text
    assert db.query(Game).filter(Game.user_id == uid).count() == 0
    assert db.query(MoveAnalysis).filter(MoveAnalysis.game_id == "mine").count() == 0
    for m in (AnalysisJob, SyncState, Report, PuzzleProgress, AiUsage, Feedback):
        assert db.query(m).filter(m.user_id == uid).count() == 0
    assert db.query(User).filter(User.id == uid).count() == 0
    pay = db.query(Payment).filter(Payment.razorpay_order_id == "order_x").one()
    assert pay.user_id is None
    assert pay.amount_paise == 14900
    # Other user's data untouched
    assert db.query(AiUsage).count() == 1
    assert db.query(Feedback).count() == 1
    assert db.query(Game).filter(Game.id == "theirs").count() == 1
    assert db.query(MoveAnalysis).filter(MoveAnalysis.game_id == "theirs").count() == 1
    # Auth cookie cleared
    assert "fastapiusersauth" in r.headers.get("set-cookie", "")
