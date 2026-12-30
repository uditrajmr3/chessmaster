"""In-app feedback: submit endpoint, owner alert, admin list/status, account deletion."""

import uuid
from datetime import datetime, timedelta

import pytest

from app.models import Feedback

from .test_admin import _mutate, add_user, admin_client  # noqa: F401 - fixture

URL = "/api/feedback"


@pytest.fixture()
def sent(monkeypatch):
    texts: list[str] = []
    monkeypatch.setattr("app.routers.feedback.notify", texts.append)
    return texts


def body(**over):
    return {"kind": "feature", "message": "Please add dark boards", **over}


def test_saves_row(verified_user_client, db, sent):
    r = verified_user_client.post(
        URL, json=body(area="puzzles", page="/puzzles", locale="hi", can_contact=True)
    )
    assert r.status_code == 201, r.text
    row = db.query(Feedback).one()
    assert str(row.user_id) == verified_user_client.get("/api/users/me").json()["id"]
    assert (row.kind, row.area, row.page, row.locale) == ("feature", "puzzles", "/puzzles", "hi")
    assert row.message == "Please add dark boards"
    assert row.can_contact is True
    assert row.status == "new"
    assert row.created_at is not None


def test_defaults(verified_user_client, db, sent):
    assert verified_user_client.post(URL, json=body()).status_code == 201
    row = db.query(Feedback).one()
    assert (row.area, row.page, row.locale, row.can_contact) == (None, None, "en", False)


@pytest.mark.parametrize("kind", ["feature", "like", "dislike", "improvement", "broken"])
def test_every_kind_accepted(verified_user_client, sent, kind):
    assert verified_user_client.post(URL, json=body(kind=kind)).status_code == 201


@pytest.mark.parametrize(
    "over",
    [
        {"message": "abcd"},
        {"message": "   abcd   "},
        {"message": "x" * 2001},
        {"kind": "rant"},
        {"area": "nowhere"},
    ],
)
def test_validation_rejects(verified_user_client, db, sent, over):
    assert verified_user_client.post(URL, json=body(**over)).status_code == 422
    assert db.query(Feedback).count() == 0
    assert sent == []


@pytest.mark.parametrize("message", ["abcde", "x" * 2000, "  " + "x" * 2000 + "\n"])
def test_length_limits_apply_after_trimming(verified_user_client, db, sent, message):
    assert verified_user_client.post(URL, json=body(message=message)).status_code == 201
    assert db.query(Feedback).one().message == message.strip()


def test_anonymous_rejected(client, db, sent):
    assert client.post(URL, json=body()).status_code == 401
    assert db.query(Feedback).count() == 0


def test_unverified_rejected(verified_user_client, db, sent):
    _mutate("a@test.com", is_verified=False)
    assert verified_user_client.post(URL, json=body()).status_code == 403
    assert db.query(Feedback).count() == 0


def test_rate_limit_ten_per_hour(verified_user_client, db, sent):
    for _ in range(10):
        assert verified_user_client.post(URL, json=body()).status_code == 201
    assert verified_user_client.post(URL, json=body()).status_code == 429
    assert db.query(Feedback).count() == 10
    assert len(sent) == 10


@pytest.mark.parametrize(
    "page,stored",
    [
        ("/report?token=secret#x", "/report"),
        ("https://chessmaster.cyou/games/abc?q=1", "/games/abc"),
        ("javascript:alert(1)", None),
        ("", None),
        ("/" + "a" * 500, "/" + "a" * 199),
    ],
)
def test_page_is_path_only(verified_user_client, db, sent, page, stored):
    assert verified_user_client.post(URL, json=body(page=page)).status_code == 201
    assert db.query(Feedback).one().page == stored
    assert "secret" not in sent[0]


def test_alert_omits_email_without_consent(verified_user_client, sent):
    verified_user_client.post(
        URL, json=body(area="games", page="/games", message="<b>*hi*</b> " + "z" * 600)
    )
    (text,) = sent
    assert "a@test.com" not in text
    assert "feature" in text and "games" in text and "/games" in text
    assert "<b>*hi*</b>" in text  # plain text message: no parse_mode, nothing to escape
    assert "z" * 488 in text and "z" * 489 not in text  # first 500 characters


def test_alert_includes_email_with_consent(verified_user_client, sent):
    verified_user_client.post(URL, json=body(can_contact=True))
    assert "a@test.com" in sent[0]


def test_notify_failure_does_not_fail_request(verified_user_client, db, monkeypatch):
    def boom(_text):
        raise RuntimeError("telegram down")

    monkeypatch.setattr("app.routers.feedback.notify", boom)
    assert verified_user_client.post(URL, json=body()).status_code == 201
    assert db.query(Feedback).count() == 1


def _seed_admin(client, db):
    a = uuid.UUID(add_user(client, "one@test.com"))
    b = uuid.UUID(add_user(client, "two@test.com"))
    now = datetime.utcnow()
    for i, (uid, kind, area, status, can) in enumerate(
        [
            (a, "feature", "puzzles", "new", True),
            (b, "broken", None, "new", False),
            (a, "feature", "games", "done", False),
        ]
    ):
        db.add(Feedback(user_id=uid, kind=kind, area=area, message=f"msg {i}", locale="en",
                        can_contact=can, status=status,
                        created_at=now - timedelta(hours=3 - i)))
    db.commit()


def test_admin_list_newest_first_with_email_and_counts(admin_client, client, db):  # noqa: F811
    _seed_admin(client, db)
    d = admin_client.get("/api/admin/feedback").json()
    assert d["total"] == 3
    assert [i["message"] for i in d["items"]] == ["msg 2", "msg 1", "msg 0"]
    assert d["items"][2]["email"] == "one@test.com"
    assert d["items"][2]["can_contact"] is True
    assert d["items"][1]["can_contact"] is False
    # UTC is explicit, so the browser converts to IST correctly.
    assert d["items"][0]["created_at"].endswith(("Z", "+00:00"))
    assert d["by_kind"] == {"feature": 2, "broken": 1}
    assert d["by_area"] == {"puzzles": 1, "games": 1, "none": 1}


def test_admin_list_filters_and_pages(admin_client, client, db):  # noqa: F811
    _seed_admin(client, db)
    get = lambda q: admin_client.get("/api/admin/feedback?" + q).json()  # noqa: E731
    assert [i["message"] for i in get("kind=feature")["items"]] == ["msg 2", "msg 0"]
    assert [i["message"] for i in get("kind=feature&status=new")["items"]] == ["msg 0"]
    d = get("page=2&page_size=2")
    assert d["total"] == 3 and [i["message"] for i in d["items"]] == ["msg 0"]
    assert admin_client.get("/api/admin/feedback?kind=nope").status_code == 422
    assert admin_client.get("/api/admin/feedback?status=nope").status_code == 422


def test_admin_status_update(admin_client, client, db):  # noqa: F811
    _seed_admin(client, db)
    fid = db.query(Feedback).filter(Feedback.message == "msg 1").one().id
    r = admin_client.patch(f"/api/admin/feedback/{fid}", json={"status": "planned"})
    assert r.status_code == 200, r.text
    db.expire_all()
    assert db.get(Feedback, fid).status == "planned"
    assert admin_client.patch(f"/api/admin/feedback/{fid}", json={"status": "x"}).status_code == 422
    assert admin_client.patch("/api/admin/feedback/99999", json={"status": "done"}).status_code == 404


def test_non_admin_blocked(verified_user_client, client, db):
    assert verified_user_client.get("/api/admin/feedback").status_code == 404
    assert verified_user_client.patch("/api/admin/feedback/1", json={"status": "done"}).status_code == 404
    assert client.get("/api/admin/feedback").status_code == 404
