// Which opening moves of a game are known theory. The book is a file of position
// hashes built by scripts/build-opening-book.mjs. Best effort: if it cannot be
// loaded, no move is labelled "book".

import { useEffect, useState } from "react";
import { Chess } from "chess.js";
import type { ReviewLabel } from "./greatMoves";
import type { MoveAnalysis } from "./types";

export const OPENING_BOOK_URL = "/data/opening-book-v1.txt";
// The great-move search waits for the book, so a hung request has to count as failed.
export const OPENING_BOOK_TIMEOUT_MS = 8_000;

const START_KEY = positionKey(new Chess().fen());
const REPLACED: readonly ReviewLabel[] = ["best", "excellent", "good"];

/** Pieces, side and castling. En passant is left out: libraries write it differently. */
export function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 3).join(" ");
}

/** Must stay identical to the copy in scripts/build-opening-book.mjs. */
export function hashPosition(key: string): string {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619) >>> 0;
    b = (Math.imul(b, 33) ^ key.charCodeAt(i)) >>> 0;
  }
  return a.toString(36) + (b % 1296).toString(36);
}

/** Number of consecutive plies from move 1 whose resulting position is in the book. */
export function bookPlies(moves: Pick<MoveAnalysis, "fen_before" | "move_san">[], book: Set<string>): number {
  if (!moves.length || positionKey(moves[0].fen_before) !== START_KEY) return 0;
  const board = new Chess();
  let n = 0;
  for (const m of moves) {
    try {
      board.move(m.move_san);
    } catch {
      break;
    }
    if (!book.has(hashPosition(positionKey(board.fen())))) break;
    n++;
  }
  return n;
}

/** Best, excellent and good become book within the first `plies`; errors and brilliant stay. */
export function applyBook(labels: ReviewLabel[], plies: number): ReviewLabel[] {
  return labels.map((l, i) => (i < plies && REPLACED.includes(l) ? "book" : l));
}

/** The page's labels: unchanged while the book is loading or if it could not be loaded. */
export function withBook(
  labels: ReviewLabel[],
  moves: Pick<MoveAnalysis, "fen_before" | "move_san">[],
  book: Set<string> | null | undefined,
): ReviewLabel[] {
  return book ? applyBook(labels, bookPlies(moves, book)) : labels;
}

let pending: Promise<Set<string> | null> | null = null;

async function fetchBook(): Promise<Set<string> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENING_BOOK_TIMEOUT_MS);
  try {
    const res = await fetch(OPENING_BOOK_URL, { signal: controller.signal });
    if (!res.ok) return null;
    const hashes = (await res.text()).split(/\s+/).filter(Boolean);
    return hashes.length ? new Set(hashes) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** One load per session; a failed one is forgotten so the next visit tries again. */
export function loadOpeningBook(): Promise<Set<string> | null> {
  pending ??= fetchBook().then((book) => {
    if (!book) pending = null;
    return book;
  });
  return pending;
}

/** undefined while loading, null if it could not be loaded. */
export function useOpeningBook(): Set<string> | null | undefined {
  const [book, setBook] = useState<Set<string> | null>();
  useEffect(() => {
    let live = true;
    loadOpeningBook().then((b) => {
      if (live) setBook(b);
    });
    return () => {
      live = false;
    };
  }, []);
  return book;
}
