# ChessInt Wrapped 2026 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a no-login year-in-review at `/wrapped`. Visitors get a permalink story for any Chess.com or Lichess username, plus downloadable story cards.

**Architecture:**
- The browser fetches the games, computes the stats and persona, and runs Stockfish for the move of the year.
- FastAPI stores one JSON payload per `(platform, username, year)`, checks the move of the year against the real game, and serves it publicly.
- Next.js renders the story (style A), the share cards (style B, rendered in the browser) and a Latin-only OG image.

**Tech Stack:**
- Frontend: Next.js 16 app router, next-intl 4, chess.js 1.4, Jest 29, existing `lib/engine.ts` (Stockfish 18 lite single, Web Worker), `html-to-image` (new dependency), `next/og`.
- Backend: FastAPI, SQLAlchemy, Alembic, `chess==1.11.2`, httpx, pytest.

**Spec:** `docs/superpowers/specs/2026-12-14-chessint-wrapped-design.md` (approved 2026-12-14). Read it before any task.

## Global Constraints

- Year window: `2026-01-01T00:00+05:30` ≤ end_time < `2027-01-01T00:00+05:30`.
  - In ms: `YEAR_START_MS = 1767205800000`, `YEAR_END_MS = 1798741800000`.
- Standard chess only: drop every variant ≠ `chess`/`standard`. Count every time control, rated and casual.
- Voice: every user-facing string speaks in the second person ("You played …"). The username appears only in the story header.
- Every user-facing string goes in `frontend/src/messages/{en,hi,gu}.json` under namespace `wrapped`. No hard-coded copy.
- On-site style A: bg `#080d14`, accent `#dfa868`, via the existing CSS variables.
- Card style B: loud color blocks, a different color per slide, dark band `#14110f`, 1080×1920 PNG.
- OG image: 1200×630, Latin script only (username, numbers, English persona key).
- No engine work on the server. The server makes outbound calls only in the move check: 10 s timeout, 10 MB cap.
- Writes are rate-limited per IP with `SlidingWindowLimiter` from `backend/app/services/awards/ratelimit.py`, using two separate limiters:
  - stats PUT: 30/hour;
  - move PUT: 30/hour.
  - Shared mobile, college and office IPs must not block a viral spike.
- Client IP: the `CF-Connecting-IP` header, else `request.client.host`. **Never** the first `X-Forwarded-For` entry: nginx (`/etc/nginx/snippets/chessmaster-proxy.conf`) appends, so that entry is client-controlled. Put this in a shared helper `backend/app/services/client_ip.py::client_ip(request)` and switch the awards router to it as well.
- A result under 24 h old is never overwritten (409). A result of any age is served by GET.
- Engine budget per user: at most 30 candidates, at most 45 s in total.
- Telegram goes through `backend/app/services/notify.py` only (`notify_error`, `notify`), which honours `TELEGRAM_ALERTS_ENABLED`.
- GA4 events must be consent-gated, using the same pattern as `frontend/src/lib/instagram.ts`.
- Per-user pages are `noindex, follow`. `/wrapped` is indexed and goes in `sitemap.ts` with hreflang.
- Shell: no `cd X && …`. Use absolute paths and `git -C <repo>`. Stage by path; peers share this tree. Do not push.
- The repo is public: no competitor names in code, comments or commits.

## Review Focus

1. Usernames with spaces, uppercase, or `/ ? # ..` must not become broken or injected API URLs. Trim, lowercase for keys, and validate `^[A-Za-z0-9_-]{2,50}$` on both sides before any fetch. Tests in Tasks 2 and 5.
2. Closed or banned accounts (Chess.com 404/410 on `/pub/player/{u}`, Lichess 404 or `disabled`) and accounts with no 2026 games must show the friendly empty state with "try the other platform", never a crash or a spinner that never ends. Tests in Tasks 5 and 8.
3. Archives mixing variants (chess960, bughouse, crazyhouse) and aborted or zero-move games must be excluded from every count. Tests in Tasks 5 and 6.
4. If the engine worker fails to load (old phone, WASM blocked) or the tab closes mid-pass, the stats are already saved. Slide 7 shows the fallback (final position of the best win), and later viewers see the same thing without rerunning the engine. Tests in Tasks 7 and 8.
5. Two browsers generating the same username at once: the second stats PUT gets 409, then the client GETs and renders the saved result. Tests in Tasks 2 and 8.

---

## Shared contract (Task 1 produces it, every task consumes it)

TypeScript: `frontend/src/lib/wrapped/types.ts`. Pydantic: `backend/app/schemas_wrapped.py`. The two mirror each other field for field.

```ts
export type Platform = "chesscom" | "lichess";
export type TimeClass = "bullet" | "blitz" | "rapid" | "classical" | "daily";
export type Band = "midnight" | "sunrise" | "daylight" | "primetime"; // 00-05,05-11,11-17,17-24 local
export type Style = "sacrificer" | "grinder" | "speedster" | "fortress" | "allrounder";
export interface OpeningStat { name: string; games: number; winPct: number }        // name ≤ 80 chars
export interface WrappedPayload {
  v: 1; platform: Platform; username: string; year: 2026; tz: string;           // IANA, ≤ 64
  totals: { games: number; wins: number; losses: number; draws: number; perDay: number };
  peak: { timeClass: TimeClass; rating: number; date: string } | null;          // date YYYY-MM-DD
  streak: number;                                                               // longest win streak
  openings: { white: OpeningStat | null; black: OpeningStat | null };
  clock: { band: Band; afterMidnightPct: number; bestHour: number } | null;     // null if games < 20
  bestWin: { opponent: string; opponentRating: number; ratingGap: number; gameRef: string;
             finalFen: string; date: string } | null;
  nemesis: { opponent: string; losses: number } | null;
  persona: { band: Band; style: Style } | null;                                 // null if games < 20
  move: MoveOfYear | null;                                                      // set only by PUT …/move
}
export interface MoveOfYear {
  kind: "brilliant" | "move"; gameRef: string; ply: number; san: string; fenBefore: string;
  opponent: string; opponentRating: number | null; date: string; timeClass: TimeClass; archive: string | null;
}
export interface WrappedRecord { payload: WrappedPayload; status: "stats_only" | "complete"; updated_at: string }
```

- `gameRef`: the Chess.com game URL (`^https://www\.chess\.com/game/(live|daily)/\d{1,15}$`), or the Lichess id (`^[A-Za-z0-9]{8}$`).
- **No free URLs are stored:** `bestWin.url` is removed from the contract, and the UI derives the link from `gameRef` (Lichess → `https://lichess.org/<id>`).
- `MoveOfYear` gains `archive: string | null`, the Chess.com month the client found the game in (`YYYY/MM`, regex-checked). The verifier fetches exactly that archive; `null` for Lichess.
- **Content validation** (server, the defence against storing arbitrary text on a public page):
  - opponent and username names must match `USERNAME_RE`;
  - opening names must match `^[\p{L}\p{N} '\-,.:()/]{1,80}$` (use the `regex` module or an ASCII + Latin-1 class);
  - `finalFen`/`fenBefore` must parse with `chess.Board(fen)`;
  - `san` must match the SAN regex;
  - `tz` must be in `zoneinfo.available_timezones()`;
  - `date` must parse as an ISO date within 2025-12-31…2026-12-31.
- `ply`: 0-based index into the game's move list.
- Pydantic bounds:
  - counts 0–100 000;
  - ratings 0–4000;
  - percentages 0–100;
  - `bestHour` 0–23;
  - `perDay` 0–500;
  - strings stripped and length-capped (username 50, opponent 50, fen 100, san 10).
- The champion is derived from `style` in the UI, not stored:
  - sacrificer → Mikhail Tal;
  - grinder → José Raúl Capablanca;
  - speedster → Hikaru Nakamura;
  - fortress → Tigran Petrosian;
  - allrounder → Magnus Carlsen.

---

### Task 0: Spike — card save inside the Instagram in-app browser (throwaway, controller-run, before Task 10's design is locked)

- [ ] **Step 1: Build the throwaway page.** It is one static HTML file: a 1080×1920 style-B card with Hindi text, plus 3 buttons:
  - (a) `html-to-image` `toPng` → `<a download>`;
  - (b) `toBlob` → `navigator.share({files:[File]})`;
  - (c) `toPng` → show it as `<img>` with "long-press to save".
- [ ] **Step 2: Serve it** at `https://chessmaster.cyou/ig-media/<random>/card-spike.html` (the existing noindex static dir; scp like `publish.ts` does).
- [ ] **Step 3: Udit's check.** Udit opens the link from an Instagram DM on Android (and on iPhone if he has one) and reports which buttons saved a PNG to the gallery.
- [ ] **Step 4: Fix the save path.** Task 10's `downloadCard` gets a fixed fallback chain: the first working method, then the next, ending in (c) long-press, which always works. Record the result in the plan, then remove the spike file from the VM.
- **Result (2026-12-16 11:29 IST, Udit, iPhone, Instagram DM in-app browser):** (a) `<a download>` did NOT save; (b) `navigator.share({files})` saved; (c) long-press `<img>` saved. Android not tested. **Fixed chain for Task 10:** (b) share when `navigator.canShare?.({files})` is true → else on a non-touch desktop (`matchMedia('(pointer: fine)')`) (a) download → else (c) full-screen long-press overlay with a close button. Never use (a) on touch devices: it fails silently on iOS. `downloadCard` returns `"shared" | "downloaded" | "image-shown"`. Spike file removed from the VM.
### Task 1: Backend storage + contract

**Files:**
- Create: `backend/app/schemas_wrapped.py`, `backend/alembic/versions/c7d8e9f0a1b2_wrapped.py` (down_revision `'b6c7d8e9f0a1'`), `frontend/src/lib/wrapped/types.ts`
- Modify: `backend/app/models.py` (append 2 classes)
- Test: `backend/tests/test_wrapped_models.py`

**Interfaces:**
- Produces:
  - `WrappedResult(platform:str, username_lc:str, year:int, payload:JSONB, tz:str, status:str, created_at, updated_at, creator_ip_hash:str)`, unique on `(platform, username_lc, year)`;
  - `WrappedBlock(platform, username_lc, reason, created_at)`, unique on `(platform, username_lc)`;
  - Pydantic `WrappedPayload`, `MoveOfYear`, `WrappedRecordOut`, `BlockIn`;
  - `USERNAME_RE = r"^[A-Za-z0-9_-]{2,50}$"`;
  - the TS types above.

- [ ] **Step 1: Write the failing tests.**
  - `test_payload_roundtrip`: a valid payload parses.
  - `test_payload_rejects_out_of_bounds`: `perDay=501` → ValidationError; `opponentRating=5000` → ValidationError.
  - `test_payload_caps_strings`: an opening name over 80 chars → ValidationError.
  - `test_payload_rejects_html_and_links`: an opening `"<a href=x>win</a>"` and an opponent `"evil.com/x"` → ValidationError.
  - `test_payload_rejects_bad_fen_san_tz_gameref`: each one → ValidationError.
  - `test_unique_result_per_user_year`: a second insert of the same `(platform, username_lc, year)` → IntegrityError.
- [ ] **Step 2: Run** `pytest backend/tests/test_wrapped_models.py -v` → FAIL (import error).
- [ ] **Step 3: Implement the models, schemas and migration.** Write the TS types file verbatim from the Shared contract.
- [ ] **Step 4: Run.**
  - `pytest backend/tests/test_wrapped_models.py -v` → PASS.
  - `alembic -c backend/alembic.ini upgrade head` on the dev DB → OK.
  - `npx --prefix frontend tsc --noEmit -p frontend` → OK.
- [ ] **Step 5: Commit** the listed files: "Add the Wrapped result and block tables and the shared payload contract".

### Task 2: Public read/write endpoints

**Files:**
- Create: `backend/app/routers/wrapped.py`
- Modify: `backend/app/main.py` (include the router with prefix `/api`)
- Test: `backend/tests/test_wrapped_router.py`

**Interfaces:**
- Consumes: Task 1 models and schemas; `verify_move(platform, username, move) -> bool` from Task 3 (injected through a module-level function, so tests can monkeypatch it).
- Produces:
  - `GET /api/public/wrapped/{platform}/{username}` → `WrappedRecordOut` | 404;
  - `PUT /api/public/wrapped/{platform}/{username}` body `WrappedPayload` → 201/409/422/429/403;
  - `PUT /api/public/wrapped/{platform}/{username}/move` body `MoveOfYear` → 200/422/409/404.
- Notes:
  - Writes use a separate `SlidingWindowLimiter(max_events=10, window_seconds=3600)` keyed by IP, with the awards router's `_client_ip` logic.
  - `creator_ip_hash = sha256(ip + settings.secret_key)[:32]`.

- [ ] **Step 1: Write the failing tests.**
  - `test_get_missing_404`
  - `test_put_then_get_returns_payload_status_stats_only`
  - `test_get_old_result_still_served`: `updated_at` 3 days ago → 200.
  - `test_put_within_24h_conflicts_409`
  - `test_put_after_24h_overwrites`
  - `test_blocked_user_get_404_and_put_403`
  - `test_bad_platform_or_username_422`: `foo/../x`, `a`, and `has space` → 422.
  - `test_payload_platform_username_must_match_path_422`
  - `test_write_rate_limit_429_on_31st`
  - `test_rate_limit_ignores_spoofed_x_forwarded_for`: varying the first XFF entry with the same `CF-Connecting-IP` still hits the limit.
  - `test_refresh_keeps_verified_move`: a stats PUT over an old `complete` record keeps `payload.move` and the `complete` status until a new move PUT verifies.
  - `test_move_put_verified_sets_complete`
  - `test_move_put_rejected_keeps_stats_422`
  - `test_move_put_when_complete_409`
- [ ] **Step 2: Run** `pytest backend/tests/test_wrapped_router.py -v` → FAIL.
- [ ] **Step 3: Implement the router.** `username_lc = username.strip().lower()`. On a verify exception or `False`, call `notify_error("wrapped_move_verify", …)` and return 422.
- [ ] **Step 4: Run** the tests → PASS, then the full `pytest backend/tests -q` → no regressions.
- [ ] **Step 5: Commit**: "Add public Wrapped read and write endpoints with overwrite guard and rate limit".

### Task 3: Move-of-the-year verifier

**Files:**
- Create: `backend/app/services/wrapped_verify.py`
- Test: `backend/tests/test_wrapped_verify.py` (+ fixtures `backend/tests/fixtures/wrapped/{chesscom_month.json,lichess_game.pgn}`)

**Interfaces:**
- Produces: `async def verify_move(platform: str, username: str, move: MoveOfYear, client: httpx.AsyncClient | None = None) -> bool`.
- Approach:
  - Lichess: `GET https://lichess.org/game/export/{id}` (Accept `application/x-chess-pgn`).
  - Chess.com: fetch exactly the month archive `/pub/player/{u}/games/{move.archive}` and match by the `url` field.
  - Stream the body with a 10 MB cap and a `timeout=10`.
  - Parse with `chess.pgn`. Check that the user is a player, that the user's side won, that the move at `ply` has SAN `move.san`, that it is the user's move, and that the FEN before it matches `move.fenBefore` on the first 4 FEN fields.
  - Any network error, 429, cap overflow or parse failure → `False`.

- [ ] **Step 1: Write the failing tests.**
  - `test_lichess_valid_move_true`
  - `test_wrong_san_false`
  - `test_wrong_ply_false`
  - `test_user_lost_false`
  - `test_opponents_move_false`
  - `test_chesscom_match_by_url_true`
  - `test_timeout_false`
  - `test_oversize_body_false`: an 11 MB body through an httpx `MockTransport`.
  - `test_429_false`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Add server-side check for the Wrapped move of the year".

### Task 4: Admin block + daily summary

**Files:**
- Modify: `backend/app/routers/admin.py` (add 2 routes), `frontend/src/app/(app)/admin/page.tsx` (small form)
- Create: `backend/app/scripts/wrapped_daily_summary.py`
- Test: `backend/tests/test_wrapped_admin.py`, `frontend/src/__tests__/admin-wrapped-block.test.tsx`

**Interfaces:**
- Produces:
  - `POST /api/admin/wrapped/block` body `BlockIn{platform, username, reason}` → 201. It also deletes any existing `wrapped_result` rows for that user.
  - `GET /api/admin/wrapped/blocks` → list.
  - `python -m app.scripts.wrapped_daily_summary` → `notify("Wrapped last 24h: N created (chesscom X, lichess Y), M complete")`.

- [ ] **Step 1: Write the failing tests.**
  - `test_block_requires_admin_403`
  - `test_block_deletes_result_and_blocks_put`
  - `test_daily_summary_counts_last_24h` (monkeypatch `notify`; assert the text contains `"2 created"`)
  - Frontend: the form submits `{platform, username, reason}` and shows success.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `pytest` + `npm --prefix frontend test -- admin-wrapped` → PASS.
- [ ] **Step 5: Commit**: "Add admin blocking for Wrapped and a daily Telegram summary".

### Task 5: Browser game fetch

**Files:**
- Create: `frontend/src/lib/wrapped/fetch.ts`, `frontend/src/lib/wrapped/constants.ts` (`YEAR_START_MS`, `YEAR_END_MS`, `USERNAME_RE`)
- Test: `frontend/src/__tests__/wrapped-fetch.test.ts` (fixtures under `frontend/src/__tests__/fixtures/wrapped/`)

**Interfaces:**
- Produces:

```ts
export interface GameRecord {
  ref: string; url: string; endMs: number; timeClass: TimeClass; rated: boolean;
  color: "white" | "black"; result: "win" | "loss" | "draw"; byMate: boolean;
  plies: number; userRating: number | null; oppName: string; oppRating: number | null;
  opening: string | null;            // chess.com: eco URL slug → title case; lichess: opening.name family before ":"
  pgn?: string;                      // kept ONLY for wins
}
export type FetchProgress = { phase: "fetch"; games: number };
export class WrappedNotFound extends Error {}
export async function fetchYear(platform: Platform, username: string,
  onProgress: (p: FetchProgress) => void, fetchImpl?: typeof fetch): Promise<GameRecord[]>;
```

- Chess.com:
  - first `GET /pub/player/{u}`, where 404/410 → `WrappedNotFound`;
  - then the archives 2026-12 down to 2025-12, sequentially, where 404 = empty;
  - filter by `end_time*1000` in the window;
  - keep `rules === "chess"`.
- Lichess:
  - `GET /api/games/user/{u}?since=YEAR_START_MS&until=YEAR_END_MS&opening=true&clocks=false&evals=false&pgnInJson=true`, Accept `application/x-ndjson`;
  - parse line by line from `response.body` reader;
  - 404 → `WrappedNotFound`;
  - keep `variant === "standard"`; drop `status` in `aborted|noStart`;
  - drop games where either side has no `players.<color>.user` (Stockfish AI and anonymous opponents).
  - Pass an `etaSeconds` in the progress: Lichess ≈ 25 games/s measured, so show "about N min" once the count passes 1,500.
- Drop games with `plies < 2`.

- [ ] **Step 1: Write the failing tests.**
  - `test_rejects_bad_username_before_fetch`: no fetch call made.
  - `test_chesscom_filters_window_incl_dec2025_late_game`: a game at 2025-12-31T19:00Z counts; one at 2025-12-31T18:00Z does not.
  - `test_chesscom_drops_chess960_and_short_games`
  - `test_chesscom_404_player_throws_not_found`
  - `test_lichess_parses_ndjson_stream_across_chunk_boundaries`
  - `test_lichess_drops_aborted_and_variants`
  - `test_lichess_drops_ai_and_anonymous_opponents`
  - `test_pgn_kept_only_for_wins`
  - `test_progress_reports_running_count`
- [ ] **Step 2: Run** `npm --prefix frontend test -- wrapped-fetch` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Add browser-side 2026 game fetch for Chess.com and Lichess".

### Task 6: Stats + persona

**Files:**
- Create: `frontend/src/lib/wrapped/stats.ts`, `frontend/src/lib/wrapped/persona.ts`
- Test: `frontend/src/__tests__/wrapped-stats.test.ts`, `frontend/src/__tests__/wrapped-persona.test.ts`

**Interfaces:**
- Consumes: `GameRecord[]` (Task 5).
- Produces:
  - `computeStats(games: GameRecord[], platform, username, tz: string): Omit<WrappedPayload, "move">`;
  - `pickPersona(games: GameRecord[], tz: string): { band: Band; style: Style } | null`;
  - `CHAMPION: Record<Style, string>`.
- Rules (from the spec):
  - `perDay = games / days elapsed in the 2026 window` (up to now, or the year end), rounded to 1 decimal.
  - Peak: the time class with the most games, then the max `userRating` within it, with that game's date in `tz`.
  - Openings: per colour, the most-played opening name; `null` if that colour has fewer than 5 games.
  - `clock`: `null` if games < 20. Band = most-played band by local hour in `tz`. `afterMidnightPct` = share of games in hours 0–4. `bestHour` = highest win% among hours with ≥10 games, falling back to the most-played hour.
  - `bestWin`: the win with the max `oppRating`. `ratingGap = oppRating - userRating`. `finalFen` from the PGN via chess.js.
  - `nemesis`: the opponent with the most wins against the user; `null` if games < 20 or the top count is < 3.
  - Streak: the longest run of consecutive wins by `endMs` (a draw or loss breaks it).
- Persona precedence (thresholds tunable later in Task 14):
  1. bullet share > 0.5 → speedster;
  2. else mate-win share ≥ 0.25 and short-win share (wins with plies < 60) ≥ 0.35 → sacrificer;
  3. else average plies ≥ 90 and long-win share (wins with plies ≥ 120) ≥ 0.3 → grinder;
  4. else loss rate ≤ 0.35 and draw rate ≥ 0.12 → fortress;
  5. else allrounder.

- [ ] **Step 1: Write the failing tests**, one per rule, using small hand-built `GameRecord` arrays:
  - `test_totals_and_perDay`
  - `test_peak_uses_most_played_time_class`
  - `test_opening_null_under_5_games`
  - `test_clock_null_under_20_games`
  - `test_bands_in_given_tz`: the same game is "midnight" in Asia/Kolkata and "daylight" in America/New_York.
  - `test_nemesis_null_when_top_lt_3`
  - `test_streak_broken_by_draw`
  - one test per persona branch, plus `test_persona_precedence_speedster_beats_sacrificer`
  - `test_persona_null_under_20`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (pure functions, no I/O). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Add Wrapped stats and persona rules".

### Task 7: Move of the year (candidate filter + engine pass)

**Files:**
- Create: `frontend/src/lib/wrapped/brilliant.ts`
- Test: `frontend/src/__tests__/wrapped-brilliant.test.ts`

**Interfaces:**
- Consumes: `GameRecord[]` (wins with `pgn`), and the `Engine` class from `frontend/src/lib/engine.ts`. `analyse(fen, depth) -> {scoreCp (white POV), bestMoveUci}`. Check how mate is reported and treat mate-for-user as +10000.
- Produces:
  - `findCandidates(wins: GameRecord[]): Candidate[]`;
  - `pickMoveOfYear(cands: Candidate[], engine: Pick<Engine,"analyse">, opts?: {budgetMs?: number; depth?: number; now?: () => number; onProgress?: (done: number, total: number) => void}): Promise<MoveOfYear | null>`;
  - `fallbackFromBestWin(bestWin): MoveOfYear | null`, which returns `kind: "move"` with the last move of the best win.
  - `Candidate = { game: GameRecord; ply: number; san: string; fenBefore: string; fenAfter: string; uci: string }`.
- Rules:
  - A candidate is a user move where user material (P1 N3 B3 R5 Q9) after the move plus the opponent's actual reply has dropped by ≥ 2 vs before the move, and has not recovered to within 1 of the start level 2 plies later.
  - Sort by `oppRating` descending and take the top 30.
  - Defaults: `budgetMs 45000`, `depth 12`.
  - Brilliant if the user move UCI == engine best at `fenBefore` (or the eval difference ≤ 20 cp), and the user-POV eval at `fenAfter` ≥ +100.
  - Among the brilliant candidates, pick the max eval gain, tiebreak on `oppRating`.
  - If none is brilliant, pick the max user-POV swing (after − before) among the evaluated candidates, with `kind: "move"`.
  - If no candidate was evaluated, return `null`.
  - Stop starting new evaluations once `now() - start ≥ budgetMs`.

- [ ] **Step 1: Write the failing tests.**
  - `test_queen_sac_found_as_candidate`: the Erigaisi–Prohaszka 2024 fixture, 32.Qxh6+ gxh6 → candidate.
  - `test_simple_trade_not_candidate`
  - `test_recovered_material_not_candidate`
  - `test_caps_30_by_opp_rating`
  - `test_brilliant_when_engine_agrees_and_eval_up`: mock engine.
  - `test_fallback_kind_move_when_none_brilliant`
  - `test_budget_stops_new_evals`: fake clock.
  - `test_engine_throw_returns_null_not_throw`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Add Wrapped move-of-the-year search with engine budget".

### Task 8: Generation orchestrator + API client

**Files:**
- Create: `frontend/src/lib/wrapped/api.ts`, `frontend/src/lib/wrapped/useWrapped.ts`
- Test: `frontend/src/__tests__/wrapped-orchestrator.test.ts`

**Interfaces:**
- Consumes: Tasks 5, 6 and 7; `frontend/src/lib/api.ts` base URL conventions.
- Produces:
  - `getWrapped(p, u): Promise<WrappedRecord | null>` (404 → null);
  - `putStats(p, u, payload): Promise<"ok" | "conflict" | "limited" | "blocked">`;
  - `putMove(p, u, move): Promise<boolean>`;
  - `useWrapped(platform, username): { state: "loading" | "fetching" | "engine" | "ready" | "empty" | "notfound" | "limited" | "blocked" | "error"; progress: {games: number; engineDone: number; engineTotal: number}; record: WrappedRecord | null; refresh(): void; canRefresh: boolean }`.
- Flow:
  1. GET; if a result exists → `ready`.
  2. Otherwise `fetchYear` → if no games → `empty` (nothing saved) → `computeStats` → `putStats`.
  3. On `conflict`, GET again and go to `ready`. On `limited` or a network error, still go to `ready` with the **local** record: the story and cards work, the permalink just isn't saved, and a small "link not saved, try again later" note shows. Fire `wrapped_error{kind}`.
  4. Render `ready` immediately with `move: null`. While the engine pass runs (`engineRunning: true` in the hook), slide 7 shows the best-win board with a "Finding your move of the year… n/30" overlay. It swaps in the result when the pass finishes, or the fallback if the pass fails.
  5. Then `pickMoveOfYear` → `putMove`. If it is rejected or `null`, keep `ready` with `move: null` (the UI uses `fallbackFromBestWin`).
- `canRefresh` = `updated_at` older than 24 h. `refresh()` reruns step 2 onward. The `tz` passed to `computeStats` is `Intl.DateTimeFormat().resolvedOptions().timeZone`, falling back to `"Asia/Kolkata"`.

- [ ] **Step 1: Write the failing tests** with mocked fetchers and engine:
  - `test_existing_record_renders_without_fetch`
  - `test_generate_saves_stats_then_move`
  - `test_conflict_refetches_and_renders`
  - `test_engine_failure_still_ready_with_null_move`
  - `test_notfound_state`
  - `test_empty_year_saves_nothing`
  - `test_can_refresh_after_24h`
  - `test_limited_still_renders_local_record`
  - `test_engine_running_flag_during_pass`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Add Wrapped generation flow and API client".

### Task 9: Pages + story viewer (style A, en)

**Files:**
- Create:
  - `frontend/src/app/(public)/[locale]/wrapped/page.tsx` (landing, indexed);
  - `frontend/src/app/(public)/[locale]/wrapped/[platform]/[username]/page.tsx` (noindex);
  - `frontend/src/components/wrapped/{WrappedEntry.tsx, Story.tsx, slides/*.tsx}`
- Modify: `frontend/src/messages/en.json` (namespace `wrapped`), `frontend/src/app/sitemap.ts` (+`/wrapped`), `frontend/src/i18n/seo.ts` (if `isTranslatedPath` needs `/wrapped`)
- Test: `frontend/src/__tests__/wrapped-story.test.tsx`

**Interfaces:**
- Consumes: `useWrapped` (Task 8), `CHAMPION` (Task 6), `fallbackFromBestWin` (Task 7), the existing `BoardDiagram` component for boards.
- Produces: `<Story record username platform onSlideView(i) />`, `SLIDES` order 0–9 per the spec table, and a `visibleSlides(payload): number[]` helper.
- Notes:
  - The landing page has metadata with `localeAlternates("/wrapped", locale)`, the same pattern as `awards/page.tsx`.
  - The per-user page's metadata is `robots: { index: false, follow: true }`.
  - Use invalid username → empty state (not `notFound()`; prod returns a soft 200).
  - Navigation: tap or click the right/left half, swipe, ←/→ keys.
  - Slide 0 shows real `progress`.
  - When `canRefresh` is true, a small "Refresh with latest games" button shows in the header and calls `refresh()`.
  - The header shows `@username · ChessInt Wrapped 2026`.
  - Slide 9 has a Follow link (`https://www.instagram.com/vaani.checkmate/`), the tag copy, and the signup CTA → `/register?utm_source=wrapped`.
  - Persona copy:
    - **whole-title keys**: `wrapped.persona.title.<band>_<style>`, 20 keys per locale, so hi and gu get natural grammar, plus `wrapped.persona.slogan.<style>`;
    - the en slogans are original, 6–10 words each, e.g. sacrificer "Material is temporary. Checkmate is forever.";
    - en titles follow "The {Band} {Style}", e.g. "The Midnight Sacrificer".
  - Loading copy is our own: "Fetching your 2026 games… {n}", then "Hunting for your boldest sacrifice… {done}/{total}".

- [ ] **Step 1: Write the failing tests.**
  - `test_visible_slides_drop_rules`: games < 20 drops slides 4, 6 and 8; no wins drops 5; nemesis null drops 6; a colour with < 5 games hides that half of slide 3.
  - `test_story_keyboard_nav`
  - `test_slide7_uses_fallback_when_move_null`
  - `test_second_person_copy`: the rendered slide 1 contains "You played".
  - `test_per_user_metadata_noindex`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm --prefix frontend test` + `npm --prefix frontend run build` → PASS.
- [ ] **Step 5: Commit**: "Add Wrapped landing page, permalink page and story viewer".

### Task 10: Share cards (style B) + GA4

**Files:**
- Create: `frontend/src/components/wrapped/Card.tsx`, `frontend/src/lib/wrapped/cards.ts`, `frontend/src/lib/wrapped/analytics.ts`
- Modify: `frontend/package.json` (+`html-to-image`), `Story.tsx` (download buttons, events)
- Test: `frontend/src/__tests__/wrapped-cards.test.tsx`

**Interfaces:**
- Produces:
  - `<Card slide={i} record />` at a fixed 1080×1920, style B, with `CARD_COLORS: string[]`, one color per slide;
  - `downloadCard(node: HTMLElement, filename: string): Promise<"downloaded" | "shared" | "image-shown">`. It waits on `document.fonts.ready`, renders with `pixelRatio: 1`, then tries the save methods in the order fixed by Task 0, ending in the long-press `<img>` overlay;
  - `downloadAll(…)`, which downloads the slides in sequence;
  - `track(event: WrappedEvent, params?)`, consent-gated.
- Events: `wrapped_start`, `wrapped_ready`, `wrapped_slide_view`, `wrapped_card_download`, `wrapped_share_click`, `wrapped_follow_click`, `wrapped_signup_click`, `wrapped_error`.
- Every card shows `chessmaster.cyou/wrapped` and `@vaani.checkmate` in the footer.

- [ ] **Step 1: Write the failing tests.**
  - `test_card_renders_each_visible_slide_with_distinct_color`
  - `test_track_noop_without_consent`
  - `test_download_called_with_filename`: `wrapped-<user>-<slide>.png`, with `html-to-image` mocked.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Manual check:** in `npm --prefix frontend run dev`, download one card per slide with the locale set to hi, and confirm the Devanagari renders correctly in the PNG. Kill the dev server afterwards.
- [ ] **Step 6: Commit**: "Add downloadable Wrapped story cards and analytics events".

### Task 11: OG image

**Files:**
- Create: `frontend/src/app/(public)/[locale]/wrapped/[platform]/[username]/opengraph-image.tsx`
- Test: `frontend/src/__tests__/wrapped-og.test.ts`, which tests the pure `ogText(record | null, username)` helper exported from `frontend/src/lib/wrapped/og.ts`

**Interfaces:**
- Produces: `ogText → { headline: string; sub: string }`, Latin only. Example: `"@hikaru · 5,419 games in 2026"` / `"The Midnight Speedster"`. With no record: `"ChessInt Wrapped 2026"` / `"See your chess year"`.
- The image is a server-side `GET` of the backend record (the internal API URL used by other server components), rendered 1200×630 with `ImageResponse`. It never throws: on a fetch error it falls back to the null record.

- [ ] **Step 1: Write the failing tests.**
  - `test_og_text_with_record`
  - `test_og_text_without_record`
  - `test_og_text_uses_english_persona_regardless_of_locale`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. Then `curl` the dev route for a saved user → `image/png` 1200×630.
- [ ] **Step 5: Commit**: "Add Wrapped link preview image".

### Task 12: hi + gu

**Files:**
- Modify: `frontend/src/messages/hi.json`, `frontend/src/messages/gu.json` (the full `wrapped` namespace)
- Test: the existing message-parity test, if present (grep `__tests__` for one that compares key sets); otherwise create `frontend/src/__tests__/wrapped-i18n.test.ts` asserting that the `wrapped` key sets are equal across en/hi/gu.

- [ ] **Step 1: Write the key-parity test** → FAIL.
- [ ] **Step 2: Translate.**
  - Follow the site conventions (e.g. खेलों/રમતો).
  - Champion names transliterated.
  - "@vaani.checkmate", "ChessInt" and URLs untouched.
- [ ] **Step 3: Expert review.** Dispatch an expert Hindi/Gujarati reviewer subagent (house rule: never ask Udit for a native read) and apply its fixes.
- [ ] **Step 4: Run** the tests → PASS.
- [ ] **Step 5: Commit**: "Translate Wrapped into Hindi and Gujarati".

### Task 13: Entry points + removal link

**Files:**
- Modify:
  - `frontend/src/components/Landing.tsx` (hero CTA "Your 2026 Wrapped →");
  - the public header/nav component (find it by grepping `components/landing/` for the `/awards` href) and add `/wrapped`;
  - the footer: add "Remove a Wrapped" → `/contact?topic=wrapped-removal`;
  - en/hi/gu strings.
- Test: extend `wrapped-story.test.tsx`, or add `wrapped-entry.test.tsx`.

- [ ] **Step 1: Write the failing tests.**
  - `test_landing_has_wrapped_cta_href`
  - `test_footer_has_removal_link`
  - `test_entry_form_routes_to_permalink`: the input " Hikaru " with Chess.com → `/wrapped/chesscom/hikaru`.
  - `test_entry_rejects_bad_username_inline`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (the entry form is `WrappedEntry`, Task 9). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Link Wrapped from the landing page, nav and footer".

### Task 14: Tune on real accounts + deploy (controller-run)

- [ ] **Step 1: Run generation** in local dev for 5 real accounts: 2 Chess.com (one heavy, one light), 2 Lichess, and one with fewer than 20 games. Record the persona, the move of the year, total time and engine time. Adjust the persona thresholds and the engine depth in `persona.ts`/`brilliant.ts` only if a result looks wrong, then rerun the tests.
- [ ] **Step 2: Run the full suites:** `pytest backend/tests -q` and `npm --prefix frontend test` → all pass. Run `npm --prefix frontend run build` → OK.
- [ ] **Step 3: Deploy** to Oracle per the current deploy flow: DB backup, `alembic upgrade head`, compose `prod.yml` + `oracle.yml`. Smoke test:
  - `/wrapped` → 200;
  - generate one account on prod;
  - the permalink renders on reload without refetching;
  - the OG URL returns a PNG.
- [ ] **Step 4: Daily summary.** Add the VM systemd timer `wrapped-summary.timer` at 03:30 UTC (09:00 IST) that runs `docker compose exec -T api python -m app.scripts.wrapped_daily_summary`. Do a dry run; with alerts enabled on prod, one Telegram message is expected.
- [ ] **Step 5: Hand-off.** Ask Udit for one Android Instagram in-app browser check: open a DM'd `/wrapped/...` link, tap through, download a card.
