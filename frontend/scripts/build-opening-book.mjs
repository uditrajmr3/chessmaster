// Builds public/data/opening-book-v1.txt from the lichess-org/chess-openings TSV files (CC0).
//
//   node scripts/build-opening-book.mjs <folder with a.tsv .. e.tsv>
//
// The file is the sorted, space-separated hashes of every position reached in any line.
// positionKey and hashPosition are duplicated in src/lib/openingBook.ts; a test pins
// known values so the two cannot drift apart.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";

// Pieces, side and castling. En passant is left out: libraries write it differently.
const positionKey = (fen) => fen.split(" ").slice(0, 3).join(" ");

function hashPosition(key) {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619) >>> 0;
    b = (Math.imul(b, 33) ^ key.charCodeAt(i)) >>> 0;
  }
  return a.toString(36) + (b % 1296).toString(36);
}

const source = process.argv[2];
if (!source) {
  console.error("usage: node scripts/build-opening-book.mjs <tsv folder>");
  process.exit(1);
}

const byHash = new Map();
for (const letter of "abcde") {
  const file = path.join(source, `${letter}.tsv`);
  const [header, ...lines] = readFileSync(file, "utf8").split("\n");
  if (header.trim() !== "eco\tname\tpgn") throw new Error(`${file}: unexpected header`);
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const where = `${file}:${i + 2}`;
    const pgn = line.split("\t")[2]?.trim();
    if (!pgn) throw new Error(`${where}: no moves`);
    const board = new Chess();
    for (const token of pgn.split(/\s+/)) {
      if (/^\d+\.$/.test(token)) continue;
      try {
        board.move(token);
      } catch {
        throw new Error(`${where}: cannot play "${token}"`);
      }
      const key = positionKey(board.fen());
      const hash = hashPosition(key);
      const other = byHash.get(hash);
      if (other !== undefined && other !== key) throw new Error(`hash collision: "${other}" / "${key}"`);
      byHash.set(hash, key);
    }
  });
}

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "data", "opening-book-v1.txt");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, [...byHash.keys()].sort().join(" "));
console.log(`${byHash.size} positions written to ${out}`);
