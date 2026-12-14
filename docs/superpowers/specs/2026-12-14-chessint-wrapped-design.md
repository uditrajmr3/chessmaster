# ChessInt Wrapped 2026 — design

Status: approved by Udit · 2026-12-14

## Intent

A free year-in-review for chess players. Anyone types a Chess.com or Lichess username, with no login, and gets a tap-through story of their 2026: games, peak rating, openings, habits, best win, nemesis, their best move of the year, and a playful persona. Every slide can be downloaded as a story-format card to post on Instagram or WhatsApp, tagging @vaani.checkmate.

Why: the feature is built to be shared. Each shared card or link brings new visitors to ChessInt and new followers to the Instagram page. Year-in-review content only lands in December and early January, so it must ship by **20 Dec 2026** and stays relevant until about **15 Jan 2027**.

Priority at the end of the story: **sharing first** (cards, the @vaani.checkmate tag, the Follow button), then signup ("See why you lost — free analysis").

## Goals

- Works for any public Chess.com or Lichess username, with no account.
- Each Wrapped has its own link that shows a rich preview in WhatsApp, X and iMessage.
- It survives a viral spike without the 2-core VM falling over.
- en, hi and gu, GA4 events and Telegram owner alerts, as on every feature.

## Non-goals

- No other years, and no comparing years.
- No full game analysis or per-game review. That's the main app; Wrapped links to it.
- No paywall. A pricing decision comes in January.
- No video export of the story.

## Anti-goals (a failure even if it works)

- Slow or blank first load inside the Instagram in-app browser on a mid-range Android phone.
- A slide that looks silly on thin data, such as a "nemesis" who beat you once.
- A card that breaks Hindi or Gujarati script.
- Any engine work on the VM.

## Approaches considered

| | Approach | Verdict |
|---|---|---|
| A | The server fetches games and computes stats in Python; the browser runs only the engine | Rejected. Every fetch comes from the single VM IP. Lichess allows one export at a time per IP at about 25 games/s (measured: 275 games in 11 s), so a viral day becomes a queue with multi-minute waits and the risk of 429s. |
| **B** | **The browser fetches games, computes the stats and runs the engine. The server saves the result, checks the move of the year, and renders the link preview** | **Chosen.** It scales with users, each user's own IP absorbs the rate limits, and the VM stays idle. Cost: new TypeScript stats code, plus a forged-stats risk (see Trust). |
| C | Mixed: the server fetches Chess.com and the browser fetches Lichess | Rejected. Two code paths for one feature. |

Measured facts behind B:
- Both APIs allow browser fetches (`access-control-allow-origin: *`).
- Chess.com, heaviest case: Hikaru's 2026 is 5,419 games and 23 MB over 12 monthly archives, fetched in 31 s on desktop.
- The browser engine is Stockfish 18 lite, single-thread, in a Web Worker (`frontend/src/lib/engine.ts`). It needs no special COOP/COEP headers.

## User flow

1. **`/wrapped`** (indexed, SEO landing): a username box plus a Chess.com/Lichess toggle. Submitting goes to the permalink.
2. **`/wrapped/{chesscom|lichess}/{username}`** (per-user, `noindex`):
   - If a saved result exists, of any age, the story renders from it straight away. A shared link keeps working until 15 Jan and beyond, and a visitor never triggers a fetch for a result that exists.
   - Once a result is over 24 h old, a small "Refresh with latest games" button appears and reruns generation. 24 h is only the overwrite window, not an expiry.
   - If no result exists, the page runs generation in the browser, showing the loading slide with real progress: "Fetching games… 1,284", then "Running the engine on the wins where you gave up material…" with a progress bar.
   - Unknown user, or no 2026 games: a friendly empty state with a "try the other platform" link. There is no hard 404, so the production soft-404 bug does not matter here.
3. The story is shown as tap-through slides (tap right/left, swipe, keyboard), on-site style **A**: the site's navy `#080d14` with amber `#dfa868`.
4. On the last slide, the story offers card downloads, the @vaani.checkmate tag, Follow, and then the signup link.

## Slides

| # | Slide | Content | Dropped when |
|---|---|---|---|
| 0 | Loading | real fetch and engine progress | — |
| 1 | Your year | games, wins, win %, games per day | never |
| 2 | Peak | peak rating in their most-played time control and its date; longest win streak | — |
| 3 | Openings | favourite opening as White and as Black: name, games, win % | fewer than 5 games with that colour |
| 4 | Your clock | the hour band they play most, the share of games after midnight, their best hour by win % | fewer than 20 games |
| 5 | Best win | the win against the highest-rated opponent: rating gap, mini board, link to the game | no wins |
| 6 | Nemesis | the opponent who beat them most | fewer than 20 games, or the top opponent has fewer than 3 wins against them |
| 7 | Move of the year | board, move in SAN, opponent, date | see Move of the year |
| 8 | Persona | title + "plays like <champion>" + one-line slogan | fewer than 20 games |
| 9 | Share | card downloads, the @vaani.checkmate tag, Follow IG, then "See why you lost — free analysis" → signup | never |

Rules that apply to every slide:
- **Voice:** every slide speaks to the player in the **second person** ("You played 1,284 games"), whoever is viewing. The username shows in the story header. One set of strings. (Udit ruling.)
- **Year:** 1 Jan to 31 Dec 2026, counted in **IST**.
- **Hour of day (slide 4):** shown in the **creator's browser time zone**, captured at generation and stored in the result.
- **Game counts** include every time control and both rated and casual games. Variants other than standard chess are excluded.

## Move of the year

The browser runs this after the stats are saved, so stats appear even if the engine is slow or fails.

1. **Candidate filter (no engine).** Take the user's moves in games they won where material was given up: the user's material, counted P=1 N=B=3 R=5 Q=9 from the user's side, drops by at least 2 after the move plus the opponent's actual reply, and does not recover within the next 2 plies.
2. **Cap.** At most 30 candidates. Prefer games against higher-rated opponents.
3. **Engine.** Evaluate the position before and after each candidate at fixed depth (builder's call on depth, about 12–14) under a **total budget of 45 s**. Stop at the budget and use what has been evaluated.
4. **Brilliant** means the move matches the engine's best move (or is within 20 cp of it), the eval from the user's side after the move is ≥ +1.0, and material was sacrificed. If several qualify, pick the highest gain in eval, with the opponent's rating as tiebreak. This matches the intent of `move_classifier.classify_move` ("worse, then better after a sacrifice").
5. **Fallback.** If nothing qualifies, use the biggest swing in eval among the evaluated candidates, labelled **"Move of the year"** rather than "Brilliant".
6. **No candidates at all** (no sacrifices): the slide shows the final position of their best win, also labelled "Move of the year".

## Persona (our own copy)

The persona is deterministic and rule-based, with no AI calls. The title is built as "The {time word} {style word}".

| Signal | Rule (thresholds are the builder's call, tuned on 5 real accounts) | Word |
|---|---|---|
| Time | most-played hour band: 00–05 / 05–11 / 11–17 / 17–24 | Midnight / Sunrise / Daylight / Prime-Time |
| Style | checkmate-win share and short-win share are high | Sacrificer → plays like **Mikhail Tal** |
| Style | long average game length and a high share of long wins | Grinder → **José Raúl Capablanca** |
| Style | over half the games are bullet | Speedster → **Hikaru Nakamura** |
| Style | low loss rate and high draw rate | Fortress → **Tigran Petrosian** |
| Style | nothing dominant | All-Rounder → **Magnus Carlsen** |

Each style gets one original slogan of 6–10 words, written for ChessInt. All persona copy is translated to hi and gu.

## Architecture

### Browser (frontend, Next.js)

- `lib/wrapped/fetch.ts`
  - **Chess.com:** fetch the monthly archives (`/pub/player/{u}/games/{yyyy}/{mm}`) one by one, starting with the latest. Archives are in UTC, so also fetch **Dec 2025**, then filter every game by `end_time` to the IST year window. 404 = no games that month.
  - **The stats pass needs no move-by-move replay.** Persona signals come from game metadata:
    - checkmate wins, from the Chess.com `result: checkmated` or the Lichess `status: mate`;
    - share of short wins, under 30 moves;
    - average game length, from the move count;
    - share of long wins, 60 or more moves, standing in for endgame wins;
    - time-control mix;
    - loss and draw rates.
  - So the persona is in the first (stats) save. Only the won games are replayed with a chess library, in the later move-of-the-year pass.
  - **Lichess:** NDJSON stream from `/api/games/user/{u}?since=<2026-01-01 IST ms>&until=<2027-01-01 IST ms>&opening=true`.
  - Parse each month or line into compact game records, then drop the raw PGN to keep phone memory low. Keep the PGN only for wins with candidate sacrifices.
- `lib/wrapped/stats.ts` holds pure functions from game records to the result JSON, unit-tested.
- `lib/wrapped/brilliant.ts` holds the candidate filter and engine pass, reusing the `engine.ts` worker.
- Cards are **rendered in the browser** (DOM → PNG at 1080×1920, e.g. `html-to-image`), card style **B** (loud color blocks, a different color per slide). This uses the browser's own font shaping, so Devanagari and Gujarati render correctly. Each slide gets a "Download card" button, plus "Download all" on slide 9.
- Uses the existing next-intl setup; all strings go in `messages/{en,hi,gu}.json`.

### Server (FastAPI + Postgres)

- **Table `wrapped_result`:**
  - columns: `platform`, `username_lc` (unique together with `year`), `year`, `payload` JSONB (stats + persona + move of the year), `tz`, `status` (`stats_only` / `complete`), `created_at`, `updated_at`, `creator_ip_hash`;
  - Alembic migration.
- **Table `wrapped_block`:** `platform`, `username_lc`, `reason`, `created_at`. Blocked usernames cannot be generated or viewed.
- Public endpoints, no auth:
  - `GET /api/public/wrapped/{platform}/{username}` returns the saved result of any age, with `updated_at` so the frontend can show the refresh button. It returns 404 only if the result is missing or blocked, and the frontend treats a 404 as "generate". There is no negative caching: an unknown user or one with no 2026 games is not saved (builder's call, accepted).
  - `PUT /api/public/wrapped/{platform}/{username}` saves stats (`stats_only`).
  - `PUT …/move` saves the move of the year.
  - Both writes are **rate-limited per IP** (about 10/hour; the builder picks nginx `limit_req` or an in-app limiter) and **refused when a result under 24 h old exists**, so nobody can overwrite a fresh one.
- **Move check on `PUT …/move`:** the request carries the game reference (the Chess.com game URL or the Lichess game id), the ply and the SAN. The server fetches that one game (Lichess `/game/export/{id}`; Chess.com the month archive, then match by game URL) with a **10 s timeout and a 10 MB cap**. It checks that the username played in it and won, and that the stated SAN was actually played at the stated ply. If any check fails, or the fetch times out, returns 429 or is too large, the move is not saved, the stats stay, and the slide shows the fallback.
- **Payload schema:** the implementation plan defines it as one shared contract, Pydantic models plus a TypeScript type, before any parallel work starts.
- **Payload validation:** fixed schema, numbers within sane bounds, strings length-capped.

### Link preview and SEO

- `opengraph-image.tsx` on the permalink route renders 1200×630 through `next/og` with the **username, headline stat and persona in Latin script only**. The persona comes from an English key, so no complex-script shaping happens on the server. This does not depend on the move of the year.
- `/wrapped` is indexed, with title, description and hreflang like the other public tools. Per-user pages are `noindex, follow`: they are thin, auto-generated, and show third-party usernames (the nemesis and best-win opponent).

### Trust and removal

- Forged stats are possible: someone could PUT a made-up payload for a username that has no fresh result. That's low stakes. Mitigations:
  - the per-IP rate limit;
  - nothing can be overwritten within 24 h;
  - the move of the year is checked on the server;
  - payload bounds.
  - Accepted risk for a free, time-boxed feature.
- **Removal:** the footer link "Remove a Wrapped" opens the existing contact page. The admin adds a `wrapped_block` row through an admin-only API endpoint plus a small form (platform, username, reason) on the existing admin page. No ownership proof is automated in v1.

### Analytics and alerts

- **GA4** (consent-gated, like `instagram_click`): `wrapped_start`, `wrapped_ready`, `wrapped_slide_view` (index), `wrapped_card_download`, `wrapped_share_click`, `wrapped_follow_click`, `wrapped_signup_click`, `wrapped_error` (kind).
- **Telegram** via `notify.py`: server errors and failed move checks, through the existing error path. Plus **one daily summary** (Wrapped created, by platform), not one ping per Wrapped. Respects `TELEGRAM_ALERTS_ENABLED`.

## Cut line

**Must ship by 20 Dec:**
- both platforms, slides 0–9, permalink + saved result, OG preview;
- card PNG download (every slide plus "all");
- en/hi/gu;
- GA4 and the Telegram daily summary;
- rate limit, move check, block table with the admin action;
- entry links to `/wrapped` from the home page hero and the nav.

**After launch (only if time allows before 15 Jan):**
- animated move playback on slide 7;
- "Rematch your nemesis" deep link;
- per-slide share button through the Web Share API (download is the v1 path);
- a story-format IG reel announcing Wrapped (the IG pipeline already exists).

## Left to the builder

- Engine depth and exact thresholds, tuned on 5 real accounts across both platforms, from light to heavy.
- The card color per slide, within style B.
- Swipe/tap library or hand-rolled.
- The rate-limit mechanism.
- Test plan:
  - unit tests for `stats.ts`, the persona rules and the candidate filter;
  - backend tests for the endpoints, the move check, blocking and the overwrite guard;
  - one manual run in the Instagram in-app browser on Android before announcing.
