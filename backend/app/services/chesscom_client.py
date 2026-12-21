import io
import re
from datetime import datetime

import chess.pgn
import httpx


class ChessComClient:
    BASE = "https://api.chess.com/pub"
    HEADERS = {"User-Agent": "ChessMaster/1.0 (chess analysis app)"}

    def _client(self) -> httpx.AsyncClient:
        # api.chess.com 301-redirects mixed-case usernames to the lowercase URL
        # (since Dec 2026) and httpx does not follow redirects by default. We
        # lowercase every username AND follow redirects as a second safety net.
        return httpx.AsyncClient(headers=self.HEADERS, timeout=30, follow_redirects=True)

    # ── Awards scanner methods ────────────────────────────────────────────
    # Added for backend/app/services/awards/scanner.py. fetch_games() above
    # already walks archives → games internally for the existing sync flow,
    # but the awards scanner needs the archive list and each month's raw
    # games separately (to filter by watermark and to keep the untouched
    # Chess.com time_class/rules fields). Same session/header/raise pattern
    # as fetch_games() and fetch_recent_games() above — no new dependencies.

    async def get_archives(self, username: str) -> list[str]:
        """Monthly archive URLs for a player, oldest first (as Chess.com returns them)."""
        async with self._client() as client:
            resp = await client.get(f"{self.BASE}/player/{username.lower()}/games/archives")
            resp.raise_for_status()
            return resp.json().get("archives", [])

    async def get_archive_games(self, archive_url: str) -> list[dict]:
        """Raw game dicts for one monthly archive (unparsed — pgn, time_class, rules, ...)."""
        async with self._client() as client:
            resp = await client.get(archive_url)
            resp.raise_for_status()
            return resp.json().get("games", [])

    async def get_stats(self, username: str) -> dict:
        """Raw `/pub/player/{u}/stats` body — ratings peaks, tactics, puzzle rush."""
        async with self._client() as client:
            resp = await client.get(f"{self.BASE}/player/{username.lower()}/stats")
            resp.raise_for_status()
            return resp.json()

    async def get_player(self, username: str) -> dict:
        """Raw `/pub/player/{u}` profile body — used by the scanner for the `country` URL."""
        async with self._client() as client:
            resp = await client.get(f"{self.BASE}/player/{username.lower()}")
            resp.raise_for_status()
            return resp.json()

    async def fetch_recent_games(self, username: str, max_games: int = 100) -> list[dict]:
        """Fetch the most recent games for a user (limited for scouting)."""
        async with self._client() as client:
            resp = await client.get(f"{self.BASE}/player/{username.lower()}/games/archives")
            resp.raise_for_status()
            archives = resp.json().get("archives", [])

            all_games = []
            # Iterate most recent archives first
            for archive_url in reversed(archives):
                resp = await client.get(archive_url)
                resp.raise_for_status()
                month_games = resp.json().get("games", [])

                for g in month_games:
                    if g.get("rules") != "chess":
                        continue
                    parsed = self._parse_game(g, username)
                    if parsed:
                        all_games.append(parsed)

                if len(all_games) >= max_games:
                    break

            # Sort by date descending and limit
            all_games.sort(key=lambda x: x["played_at"], reverse=True)
            return all_games[:max_games]

    async def fetch_games(self, username: str) -> list[dict]:
        """Fetch all games for a user from Chess.com."""
        async with self._client() as client:
            # Get archive list
            resp = await client.get(f"{self.BASE}/player/{username.lower()}/games/archives")
            resp.raise_for_status()
            archives = resp.json().get("archives", [])

            all_games = []
            for archive_url in archives:
                resp = await client.get(archive_url)
                resp.raise_for_status()
                month_games = resp.json().get("games", [])

                for g in month_games:
                    if g.get("rules") != "chess":
                        continue

                    parsed = self._parse_game(g, username)
                    if parsed:
                        all_games.append(parsed)

            return all_games

    def _parse_game(self, g: dict, username: str) -> dict | None:
        pgn_str = g.get("pgn")
        if not pgn_str:
            return None

        white = g.get("white", {})
        black = g.get("black", {})
        white_name = white.get("username", "").lower()
        black_name = black.get("username", "").lower()
        is_white = white_name == username.lower()

        player = white if is_white else black
        opponent = black if is_white else white

        player_result = player.get("result", "")
        if player_result == "win":
            result = "win"
        elif player_result in (
            "checkmated", "timeout", "resigned", "abandoned",
            "kingofthehill", "threecheck",
        ):
            result = "loss"
        else:
            result = "draw"

        # Parse ECO from PGN headers
        eco = None
        opening_name = None
        try:
            game = chess.pgn.read_game(io.StringIO(pgn_str))
            if game:
                eco = game.headers.get("ECO")
                eco_url = game.headers.get("ECOUrl", "")
                if eco_url:
                    opening_name = eco_url.split("/")[-1].replace("-", " ").title()
                elif game.headers.get("Opening"):
                    opening_name = game.headers.get("Opening")
                # Count moves
                num_moves = sum(1 for _ in game.mainline_moves())
        except Exception:
            num_moves = 0

        end_time = g.get("end_time", 0)
        played_at = datetime.utcfromtimestamp(end_time) if end_time else datetime.utcnow()

        accuracies = g.get("accuracies", {})
        player_accuracy = accuracies.get("white" if is_white else "black")

        return {
            "platform": "chesscom",
            "platform_id": g.get("uuid", str(g.get("url", ""))),
            "pgn": pgn_str,
            "white_username": white_name,
            "black_username": black_name,
            "player_color": "white" if is_white else "black",
            "time_class": g.get("time_class", ""),
            "time_control": g.get("time_control", ""),
            "result": result,
            "result_detail": player_result,
            "player_rating": player.get("rating", 0),
            "opponent_rating": opponent.get("rating", 0),
            "opening_eco": eco,
            "opening_name": opening_name,
            "num_moves": num_moves,
            "played_at": played_at,
            "platform_accuracy": player_accuracy,
        }
