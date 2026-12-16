"""Move-of-the-year verification against the platform's public game data.

Replaced in Task 3.
"""
from __future__ import annotations

from ..schemas_wrapped import MoveOfYear


async def verify_move(platform: str, username: str, move: MoveOfYear) -> bool:
    return False
