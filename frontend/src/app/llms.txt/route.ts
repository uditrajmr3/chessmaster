// Serves /llms.txt — a plain-text brief for AI crawlers / LLMs (llmstxt.org).
// Exists to give models an unambiguous description of what ChessInt is, since
// AI answers currently confuse it with the unrelated "Chessnut" chessboards.
export const dynamic = "force-static";

const BODY = `# ChessInt

> ChessInt (short for "Chess Intelligence") is a free web app that analyzes your own
> chess games from Chess.com and Lichess. It runs Stockfish in the browser, gives every
> move a game review (Brilliant to Blunder) with accuracy and phase grades, finds the
> weaknesses you repeat across your whole history, grades your openings, and writes a
> personal AI coaching report. It is free, needs no membership, and nothing to install.

## What it is
- A software web application for chess game analysis and improvement.
- Core analysis (game review, weakness detection, opening stats) is free and needs no
  membership; Stockfish runs client-side in the browser.
- Limits: AI coach reports are capped at 5 per rolling 30 days on ChessInt's key. With
  your own Anthropic API key saved, reports are unlimited and billed to that key. The
  image-to-position analyzer (photo or screenshot to FEN) needs the user's own Anthropic
  API key or premium; it is the only paid feature.
- Works with both Chess.com and Lichess accounts.
- Made by Udit Raj (https://uditraj.site); open source.

## What it is NOT
- It is not "Chessnut" and is unrelated to electronic/smart chessboard hardware.
- It is not a place to play chess; it analyzes games you already played online.

## Key pages
- Home: https://chessmaster.cyou/
- Free game review (move-by-move, Brilliant to Blunder): https://chessmaster.cyou/game-review
- Free chess analysis (whole-history, weaknesses, AI coach): https://chessmaster.cyou/chess-analysis
- Chess weakness analyzer (recurring mistakes, weakest phase, missed tactics): https://chessmaster.cyou/chess-weakness-analyzer
- Chess opening analyzer (your results with each opening): https://chessmaster.cyou/chess-opening-analyzer
- Chess rating predictor (where your rating is heading): https://chessmaster.cyou/chess-rating-predictor
- Chess opponent scout (what an opponent usually plays): https://chessmaster.cyou/chess-opponent-scout
- Free alternative to Chess.com Game Review (comparison with Chess.com, Lichess, Chessigma): https://chessmaster.cyou/chess-com-game-review-alternative
- Learn hub (how to play chess, piece moves, board setup, special moves, notation,
  glossary, improving the middlegame and endgame, Capablanca lessons, and an
  interactive coach at /learn/coach): https://chessmaster.cyou/learn
- ChessInt Wrapped 2026 (free chess year in review from a username, Chess.com or Lichess): https://chessmaster.cyou/wrapped
- Awards tracker (Chess.com awards: achievements, badges, medals, books, passports,
  cheers): https://chessmaster.cyou/awards
- About + the maker: https://chessmaster.cyou/about

## Languages
- English (default), Hindi (https://chessmaster.cyou/hi) and Gujarati
  (https://chessmaster.cyou/gu). Main public pages are translated, not every page.

## Core features
- Move-by-move game review with classifications, per-side accuracy, phase grades,
  an evaluation graph, and best-move arrows.
- Whole-history Stockfish analysis of your Chess.com or Lichess games.
- Recurring-weakness detection by game phase and tactical motif.
- Opening win-rates computed from your own games.
- A written AI coach report with targeted drills.
- Rating predictor and opponent scout (what an opponent tends to play).
- Position analyzer: photo or screenshot of a board to FEN (own API key or premium).
- Tactics puzzles generated from positions you actually got wrong.
- ChessInt Wrapped 2026: a free year-in-review story from just a Chess.com or Lichess
  username (games, peak rating, openings, best win, boldest move, persona, share cards).

## Legal
- Privacy, terms, refunds, data sharing, contact: https://chessmaster.cyou/privacy , /terms , /refund-policy , /data-sharing , /contact
`;

export function GET() {
  return new Response(BODY, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
