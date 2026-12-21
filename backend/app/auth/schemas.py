import re
import uuid
from urllib.parse import urlparse

from fastapi_users import schemas
from pydantic import BaseModel, Field, field_validator

_CHESSCOM_RE = re.compile(r"[A-Za-z0-9_-]{3,25}")
_LICHESS_RE = re.compile(r"[A-Za-z0-9_-]{2,30}")


def _from_profile_url(value: str, hosts: tuple[str, ...]) -> str:
    """Reduce a pasted profile URL to the bare username; anything else passes through."""
    candidate = value if "://" in value else f"https://{value}"
    parsed = urlparse(candidate)
    host = (parsed.hostname or "").lower()
    if host not in hosts:
        return value
    parts = [p for p in parsed.path.split("/") if p]
    if parts and parts[0] in ("member", "players", "@") and len(parts) > 1:
        return parts[1]
    if parts and parts[0].startswith("@") and len(parts[0]) > 1:
        return parts[0][1:]
    return value


def _clean_username(value: str | None, *, platform: str) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if value == "":
        return ""  # settings form sends "" to unlink the account
    if platform == "Chess.com":
        value = _from_profile_url(value, ("chess.com", "www.chess.com"))
        pattern, rule = _CHESSCOM_RE, "3-25 characters"
    else:
        value = _from_profile_url(value, ("lichess.org", "www.lichess.org"))
        pattern, rule = _LICHESS_RE, "2-30 characters"
    if "@" in value or any(c.isspace() for c in value):
        raise ValueError(
            f"Enter your {platform} username only, not an email address or text with spaces."
        )
    if not pattern.fullmatch(value):
        raise ValueError(
            f"Invalid {platform} username: use letters, digits, '_' or '-' ({rule})."
        )
    return value


class _PlatformUsernames(BaseModel):
    lichess_username: str | None = None
    chesscom_username: str | None = None

    @field_validator("lichess_username")
    @classmethod
    def _v_lichess(cls, v):
        return _clean_username(v, platform="Lichess")

    @field_validator("chesscom_username")
    @classmethod
    def _v_chesscom(cls, v):
        return _clean_username(v, platform="Chess.com")


class UserRead(schemas.BaseUser[uuid.UUID]):
    lichess_username: str | None = None
    chesscom_username: str | None = None
    has_own_api_key: bool = False
    is_premium: bool = False
    premium_active: bool = False


class SignupSource(BaseModel):
    """First-touch attribution captured client-side (ci_src cookie). Extra
    keys are ignored. Never echoed back — not part of UserRead."""

    ref: str | None = Field(default=None, max_length=255)
    utm_source: str | None = Field(default=None, max_length=100)
    utm_medium: str | None = Field(default=None, max_length=100)
    utm_campaign: str | None = Field(default=None, max_length=100)
    landing: str | None = Field(default=None, max_length=200)


class UserCreate(_PlatformUsernames, schemas.BaseUserCreate):
    signup_source: SignupSource | None = None


class UserUpdate(_PlatformUsernames, schemas.BaseUserUpdate):
    # Write-only: set to unlock all AI features for free using the user's own
    # Anthropic key; send "" to remove it. Never echoed back — see UserRead.
    own_anthropic_api_key: str | None = None
