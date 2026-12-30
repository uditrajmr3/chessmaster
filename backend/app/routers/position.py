from fastapi import APIRouter, Depends, HTTPException, UploadFile, File

from ..auth.deps import current_verified_user
from ..auth.models import User
from ..config import settings
from ..services.ai_usage import record_ai_usage
from ..services.notify import notify_error
from ..services.position_vision import (
    ALLOWED_MEDIA_TYPES,
    PositionReadError,
    read_position_from_image,
)

router = APIRouter(tags=["position"])

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10MB


@router.get("/position/access")
def get_position_access(user: User = Depends(current_verified_user)):
    """Whether this user can use the position analyzer right now, and why."""
    if user.has_own_api_key:
        return {"allowed": True, "reason": "own_key"}
    if user.premium_active:
        return {"allowed": True, "reason": "premium"}
    return {"allowed": False, "reason": "locked"}


@router.post("/position/analyze")
async def analyze_position(
    image: UploadFile = File(...),
    user: User = Depends(current_verified_user),
):
    own_key = user.own_anthropic_api_key
    if own_key:
        api_key = own_key
    elif user.premium_active:
        if not settings.anthropic_api_key:
            raise HTTPException(500, "ANTHROPIC_API_KEY not set in .env")
        api_key = settings.anthropic_api_key
    else:
        raise HTTPException(
            402,
            "The position analyzer uses the Claude API, which costs real money "
            "per use. Add your own Anthropic API key in Settings to use it for "
            "free, or upgrade to premium.",
        )

    image_bytes = await image.read()
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Image too large (max 10MB).")

    media_type = image.content_type or "application/octet-stream"
    ok = False
    try:
        result = await read_position_from_image(image_bytes, media_type, api_key)
        ok = True
    except PositionReadError as e:
        raise HTTPException(422, str(e))
    except Exception as e:
        notify_error(
            f"position:{type(e).__name__}",
            f"Position analysis failed: user={user.id} {repr(e)[:500]}",
        )
        raise HTTPException(502, "Position analysis failed. Please try again later.")
    finally:
        # An unsupported image type is rejected before the model is called.
        if media_type in ALLOWED_MEDIA_TYPES:
            record_ai_usage(user.id, "position", "own" if own_key else "premium", ok)

    return result
