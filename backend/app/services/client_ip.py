"""Client IP for rate limiting and abuse hashing.

Behind Cloudflare and nginx, `X-Forwarded-For` is appended to by each hop, so
its first entry is client-controlled and must never be trusted. We use the
`CF-Connecting-IP` header (set by Cloudflare), else the socket peer address.
"""
from __future__ import annotations

from fastapi import Request


def client_ip(request: Request) -> str:
    cf = request.headers.get("cf-connecting-ip", "").strip()
    if cf:
        return cf
    return request.client.host if request.client else "unknown"
