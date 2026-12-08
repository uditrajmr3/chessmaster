"""READ-ONLY export of postable chess moments for Instagram content.

Run inside the api container:
    INSTA_EXPORT_KEY=<secret> python -m app.scripts.insta_export --emails a@x.com,b@y.com [--out PATH] [--min-swing 300] [--include-great]

INSTA_EXPORT_KEY is required (min 16 chars) and keys the moment-id HMAC. Generate one with:
    python -c "import secrets;print(secrets.token_hex(32))"
Keep the same key across runs so moment ids stay stable (used for dedupe).

Only accounts whose email is in the allow-list are read. Output is anonymised:
accounts become A1, A2...; moment ids are HMAC-SHA256 keyed truncations; no emails,
usernames, platform game ids/URLs, dates or PGN headers are emitted.
Eval POV: ingest (services/analysis_ingest.py) converts the client's white-POV evals
to the USER's POV for every row (by game.player_color, not by who moved), so opponent
rows are already in player POV and are emitted unchanged (clamped to +-1000).
The script only SELECTs and never commits.
"""

import argparse
import hashlib
import hmac
import json
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone

from sqlalchemy import func, select

from app.auth.models import User
from app.models import Game, MoveAnalysis

EVAL_CAP = 1000.0  # centipawns; mate scores are clamped to +-this
CANDIDATE_CLASSES = ("blunder", "mistake", "brilliant")  # "great" only with include_great
ALL_LABELS = ("brilliant", "great", "good", "book", "inaccuracy", "mistake", "blunder")
SAMPLE_LABELS = ("brilliant", "good", "book", "inaccuracy")
SAMPLE_CAP = 40
CONTEXT_PLIES = 6  # plies shown after the moment
PREV_PLIES = 2  # plies shown before the moment
TIME_BUCKETS = (">120s", "30-120s", "<30s", "unknown")


def _cap(v: float | None) -> float | None:
    if v is None:
        return None
    return max(-EVAL_CAP, min(EVAL_CAP, float(v)))


def _bucket_rating(r: int | None) -> int | None:
    return None if r is None else (int(r) // 100) * 100


def _time_bucket(t: float | None) -> str:
    if t is None:
        return "unknown"
    if t > 120:
        return ">120s"
    if t >= 30:
        return "30-120s"
    return "<30s"


def _piece_count(fen: str) -> int:
    return sum(1 for c in fen.split(" ")[0] if c.isalpha())


def _side_to_move(fen: str) -> str:
    parts = fen.split(" ")
    return "white" if len(parts) > 1 and parts[1] == "w" else "black"


KEY_ENV = "INSTA_EXPORT_KEY"
MIN_KEY_LEN = 16


def _export_key() -> bytes:
    key = os.environ.get(KEY_ENV, "")
    if len(key) < MIN_KEY_LEN:
        raise ValueError(
            f"{KEY_ENV} must be set to a secret of at least {MIN_KEY_LEN} characters "
            '(generate: python -c "import secrets;print(secrets.token_hex(32))")'
        )
    return key.encode()


def _moment_id(key: bytes, game_id: str, ply: int) -> str:
    return hmac.new(key, f"{game_id}:{ply}".encode(), hashlib.sha256).hexdigest()[:12]


def _game_key(key: bytes, game_id: str) -> str:
    return hmac.new(key, f"game:{game_id}".encode(), hashlib.sha256).hexdigest()[:12]


def _ply_ctx(row) -> dict:
    return {
        "ply": row.move_number,
        "san": row.move_san,
        "by": "player" if row.is_player_move else "opponent",
        "eval_after_pov": _cap(row.eval_after),  # already player POV (see module docstring)
    }


def _motifs(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
    except (ValueError, TypeError):
        return []
    return [str(m) for m in val] if isinstance(val, list) else []


def export(
    session, emails: list[str], min_swing: float = 300.0, include_great: bool = False
) -> dict:
    emails = [e.strip().lower() for e in emails if e and e.strip()]
    if not emails:
        raise ValueError("an --emails allow-list is required")
    key = _export_key()

    if session.get_bind().dialect.name == "postgresql":
        from sqlalchemy import text

        session.execute(text("SET TRANSACTION READ ONLY"))

    users = session.execute(
        select(User.id, User.email)
        .where(func.lower(User.email).in_(emails))
        .order_by(User.email)
    ).all()
    alias_by_user = {u.id: f"A{i}" for i, u in enumerate(users, start=1)}

    games_by_alias: Counter = Counter()
    analysed_by_alias: Counter = Counter()
    by_class: Counter = Counter()
    by_phase: Counter = Counter()
    by_motif: Counter = Counter()
    blunders_phase: dict = defaultdict(Counter)
    blunders_time: dict = defaultdict(Counter)
    moments: list[dict] = []
    games_out: list[dict] = []
    label_totals: Counter = Counter()
    samples: dict[str, list[dict]] = {lb: [] for lb in SAMPLE_LABELS}
    candidate_classes = CANDIDATE_CLASSES + (("great",) if include_great else ())

    for user_id, alias in alias_by_user.items():
        games = session.execute(
            select(
                Game.id,
                Game.time_class,
                Game.result,
                Game.player_rating,
                Game.opponent_rating,
                Game.player_color,
                Game.opening_eco,
                Game.opening_name,
                Game.num_moves,
            )
            .where(Game.user_id == user_id)
            .order_by(Game.id)
        ).all()
        games_by_alias[alias] = len(games)
        game_map = {g.id: g for g in games}
        for g in games:
            games_out.append(
                {
                    "game_key": _game_key(key, g.id),
                    "account": alias,
                    "result": g.result,
                    "opening_eco": g.opening_eco,
                    "opening_name": g.opening_name,
                    "time_class": g.time_class,
                    "player_color": g.player_color,
                    "num_moves": g.num_moves,
                    "player_rating_bucket": _bucket_rating(g.player_rating),
                    "opponent_rating_bucket": _bucket_rating(g.opponent_rating),
                }
            )
        if not games:
            continue
        ids = list(game_map)
        # Whole games are loaded together so next/prev context is available.
        for i in range(0, len(ids), 100):
            rows = session.execute(
                select(MoveAnalysis)
                .where(MoveAnalysis.game_id.in_(ids[i : i + 100]))
                .order_by(MoveAnalysis.game_id, MoveAnalysis.move_number)
            ).scalars()
            by_game: dict[str, dict[int, MoveAnalysis]] = defaultdict(dict)
            for r in rows:
                by_game[r.game_id][r.move_number] = r
            for gid, plies in by_game.items():
                g = game_map[gid]
                gkey = _game_key(key, gid)

                def build(m, eb, ea, swing, motifs, mid):
                    return {
                        "id": mid,
                        "game_key": gkey,
                        "ply": m.move_number,
                        "account": alias,
                        "opening_eco": g.opening_eco,
                        "opening_name": g.opening_name,
                        "player_color": g.player_color,
                        "fen_before": m.fen_before,
                        "move_played_san": m.move_san,
                        "best_move_san": m.best_move_san,
                        "eval_before": eb,
                        "eval_after": ea,
                        "swing_cp": swing,
                        "classification": m.classification,
                        "game_phase": m.game_phase,
                        "tactical_motifs": motifs,
                        "time_remaining": m.time_remaining,
                        "piece_count": _piece_count(m.fen_before),
                        "side_to_move": _side_to_move(m.fen_before),
                        "time_class": g.time_class,
                        "player_rating_bucket": _bucket_rating(g.player_rating),
                        "opponent_rating_bucket": _bucket_rating(g.opponent_rating),
                        "result": g.result,
                        "prev": [
                            _ply_ctx(plies[p])
                            for p in range(m.move_number - PREV_PLIES, m.move_number)
                            if p in plies
                        ],
                        "next": [
                            _ply_ctx(plies[p])
                            for p in range(m.move_number + 1, m.move_number + 1 + CONTEXT_PLIES)
                            if p in plies
                        ],
                    }

                for m in plies.values():
                    if not m.is_player_move:
                        continue
                    analysed_by_alias[alias] += 1
                    label_totals[m.classification] += 1
                    eb, ea = _cap(m.eval_before), _cap(m.eval_after)
                    swing = None if eb is None or ea is None else eb - ea
                    if m.classification == "blunder":
                        blunders_phase[alias][m.game_phase] += 1
                        blunders_time[alias][_time_bucket(m.time_remaining)] += 1
                    mid = _moment_id(key, m.game_id, m.move_number)
                    motifs = _motifs(m.tactical_motifs)
                    if m.classification in samples:
                        bucket = samples[m.classification]
                        if len(bucket) < SAMPLE_CAP or mid < bucket[-1]["id"]:
                            bucket.append(build(m, eb, ea, swing, motifs, mid))
                            bucket.sort(key=lambda x: x["id"])
                            del bucket[SAMPLE_CAP:]
                    is_candidate = m.classification in candidate_classes or (
                        swing is not None and abs(swing) >= min_swing
                    )
                    if not is_candidate:
                        continue
                    by_class[m.classification] += 1
                    by_phase[m.game_phase] += 1
                    for mo in motifs:
                        by_motif[mo] += 1
                    moments.append(build(m, eb, ea, swing, motifs, mid))

    session.rollback()  # end the read-only transaction; nothing was written
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "accounts": len(users),
        "summary": {
            "total_games": sum(games_by_alias.values()),
            "games_by_account": dict(games_by_alias),
            "analysed_moves_by_account": dict(analysed_by_alias),
            "moments_total": len(moments),
            "label_totals": {lb: label_totals.get(lb, 0) for lb in ALL_LABELS},
            "moments_by_classification": dict(by_class),
            "moments_by_phase": dict(by_phase),
            "moments_by_motif": dict(by_motif),
            "blunders_by_phase": {a: dict(c) for a, c in blunders_phase.items()},
            "blunders_by_time_remaining": {
                a: {b: c.get(b, 0) for b in TIME_BUCKETS} for a, c in blunders_time.items()
            },
        },
        "games": games_out,
        "moments": moments,
        "label_samples": samples,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--emails", required=True, help="comma-separated allow-list of account emails")
    p.add_argument("--out", default="/tmp/insta_export.json")
    p.add_argument("--min-swing", type=float, default=300.0)
    p.add_argument("--include-great", action="store_true", help="also export 'great' moves")
    args = p.parse_args(argv)

    emails = [e for e in args.emails.split(",") if e.strip()]
    if not emails:
        p.error("--emails must contain at least one email")
    try:
        _export_key()
    except ValueError as exc:
        p.error(str(exc))

    from app.database import SessionLocal

    with SessionLocal() as session:
        data = export(session, emails, min_swing=args.min_swing, include_great=args.include_great)
    with open(args.out, "w") as f:
        json.dump(data, f, indent=2)
    print(
        f"Exported {len(data['moments'])} moments from {data['accounts']} account(s) -> {args.out}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
