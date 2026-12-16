"""client_ip: CF-Connecting-IP, else the socket peer; never X-Forwarded-For."""

from starlette.requests import Request

from app.services.client_ip import client_ip


def make(headers, peer=("10.0.0.5", 1234)):
    return Request(
        {
            "type": "http",
            "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
            "client": peer,
        }
    )


def test_uses_cf_connecting_ip():
    assert client_ip(make({"CF-Connecting-IP": "9.9.9.9"})) == "9.9.9.9"


def test_falls_back_to_peer_host():
    assert client_ip(make({})) == "10.0.0.5"


def test_x_forwarded_for_does_not_change_key():
    assert client_ip(make({"X-Forwarded-For": "1.2.3.4, 5.6.7.8"})) == "10.0.0.5"
    assert client_ip(make({"X-Forwarded-For": "8.8.8.8"})) == "10.0.0.5"
    assert client_ip(make({"CF-Connecting-IP": "9.9.9.9", "X-Forwarded-For": "1.1.1.1"})) == "9.9.9.9"


def test_no_client_is_unknown():
    assert client_ip(make({}, peer=None)) == "unknown"
