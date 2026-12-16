/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import {
  fetchYear,
  WrappedNotFound,
  WrappedRateLimited,
  WrappedInvalidUsername,
  type FetchProgress,
} from "@/lib/wrapped/fetch";

const FIX = join(__dirname, "fixtures", "wrapped");
const read = (n: string) => readFileSync(join(FIX, n), "utf8");

const jsonRes = (body: unknown, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

function streamRes(text: string, chunkSize: number, status = 200): Response {
  const bytes = new TextEncoder().encode(text);
  let i = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    body: {
      getReader() {
        return {
          async read() {
            if (i >= bytes.length) return { done: true, value: undefined };
            const value = bytes.slice(i, i + chunkSize);
            i += chunkSize;
            return { done: false, value };
          },
        };
      },
    },
  } as unknown as Response;
}

function chesscomFetch(opts: { player?: number } = {}) {
  return jest.fn(async (url: string) => {
    if (/\/pub\/player\/[^/]+$/.test(url)) return jsonRes({}, opts.player ?? 200);
    if (url.endsWith("/games/2026/12")) return jsonRes(JSON.parse(read("chesscom-2026-12.json")));
    if (url.endsWith("/games/2025/12")) return jsonRes(JSON.parse(read("chesscom-2025-12.json")));
    return jsonRes({}, 404);
  });
}

beforeEach(() => {
  jest.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 20));
});
afterEach(() => jest.restoreAllMocks());

describe("fetchYear", () => {
  test("rejects bad username before fetch", async () => {
    const f = jest.fn();
    for (const u of ["a", "a/b", "a b?", "..", "x#y", "a".repeat(51), ""]) {
      await expect(fetchYear("chesscom", u, () => {}, f as never)).rejects.toBeInstanceOf(
        WrappedInvalidUsername,
      );
      await expect(fetchYear("lichess", u, () => {}, f as never)).rejects.toBeInstanceOf(
        WrappedInvalidUsername,
      );
    }
    expect(f).not.toHaveBeenCalled();
  });

  test("trims and lowercases username in URLs", async () => {
    const f = chesscomFetch();
    await fetchYear("chesscom", "  Me ", () => {}, f as never);
    expect(f.mock.calls[0][0]).toBe("https://api.chess.com/pub/player/me");
  });

  test("chesscom filters window incl dec2025 late game", async () => {
    const f = chesscomFetch();
    const games = await fetchYear("chesscom", "me", () => {}, f as never);
    const refs = games.map((g) => g.ref);
    expect(refs).toContain("https://www.chess.com/game/live/200000001");
    expect(refs).not.toContain("https://www.chess.com/game/live/200000002");
  });

  test("chesscom drops chess960 and short games", async () => {
    const f = chesscomFetch();
    const games = await fetchYear("chesscom", "me", () => {}, f as never);
    const refs = games.map((g) => g.ref);
    expect(refs).not.toContain("https://www.chess.com/game/live/100000004");
    expect(refs).not.toContain("https://www.chess.com/game/live/100000005");
    expect(games).toHaveLength(4);
  });

  test("chesscom maps fields", async () => {
    const f = chesscomFetch();
    const games = await fetchYear("chesscom", "me", () => {}, f as never);
    const g1 = games.find((g) => g.ref.endsWith("100000001"))!;
    expect(g1).toMatchObject({
      url: g1.ref, timeClass: "blitz", rated: true, color: "white", result: "win",
      byMate: true, plies: 9, userRating: 1500, oppName: "Opp1", oppRating: 1450,
      opening: "Italian Game Two Knights Defense", endMs: 1796000000000,
    });
    const g2 = games.find((g) => g.ref.endsWith("100000002"))!;
    expect(g2).toMatchObject({ color: "black", result: "draw", byMate: false, plies: 6, opening: "Queens Gambit Declined" });
    expect(g2.pgn).toBeUndefined();
    const g3 = games.find((g) => g.ref.endsWith("100000003"))!;
    expect(g3).toMatchObject({ result: "loss", timeClass: "bullet", opening: null, plies: 3 });
  });

  test("chesscom skips future months and fetches sequentially newest first", async () => {
    (Date.now as jest.Mock).mockReturnValue(Date.UTC(2026, 1, 10));
    const f = chesscomFetch();
    await fetchYear("chesscom", "me", () => {}, f as never);
    const urls = f.mock.calls.map((c) => c[0] as string);
    expect(urls).toContain("https://api.chess.com/pub/player/me/games/2026/02");
    expect(urls).not.toContain("https://api.chess.com/pub/player/me/games/2026/03");
    expect(urls[urls.length - 1]).toBe("https://api.chess.com/pub/player/me/games/2025/12");
  });

  test("chesscom 404 player throws not found", async () => {
    const f = chesscomFetch({ player: 404 });
    await expect(fetchYear("chesscom", "me", () => {}, f as never)).rejects.toBeInstanceOf(WrappedNotFound);
    const f2 = chesscomFetch({ player: 410 });
    await expect(fetchYear("chesscom", "me", () => {}, f2 as never)).rejects.toBeInstanceOf(WrappedNotFound);
  });

  test("chesscom non-404 archive error throws", async () => {
    const f = jest.fn(async (url: string) =>
      /\/pub\/player\/[^/]+$/.test(url) ? jsonRes({}) : jsonRes({}, 500),
    );
    await expect(fetchYear("chesscom", "me", () => {}, f as never)).rejects.toThrow();
  });

  test("pgn kept only for wins", async () => {
    const f = chesscomFetch();
    const games = await fetchYear("chesscom", "me", () => {}, f as never);
    for (const g of games) expect(g.pgn !== undefined).toBe(g.result === "win");
    expect(games.some((g) => g.result === "win")).toBe(true);
  });

  test("lichess parses ndjson stream across chunk boundaries", async () => {
    const f = jest.fn(async (..._a: unknown[]) => streamRes(read("lichess.ndjson"), 37));
    const games = await fetchYear("lichess", "Me", () => {}, f as never);
    expect(games.map((g) => g.ref)).toEqual(["abcd1234", "efgh5678", "ijkl9012"]);
    const url = f.mock.calls[0][0] as string;
    expect(url).toContain("https://lichess.org/api/games/user/me?");
    expect(url).toContain("since=1767205800000");
    expect(url).toContain("until=1798741800000");
    expect(url).toContain("pgnInJson=true");
    const [a, b, c] = games;
    expect(a).toMatchObject({
      url: "https://lichess.org/abcd1234", timeClass: "blitz", color: "white", result: "win",
      byMate: true, plies: 7, userRating: 1700, oppName: "Rival", oppRating: 1650,
      opening: "Sicilian Defense", rated: true, endMs: 1790000300000,
    });
    expect(a.pgn).toBeDefined();
    expect(b).toMatchObject({ color: "black", result: "loss", timeClass: "classical", opening: "Queen's Pawn Game", byMate: false });
    expect(b.pgn).toBeUndefined();
    expect(c).toMatchObject({ result: "draw", timeClass: "bullet" });
  });

  test("lichess handles final line without newline", async () => {
    const text = read("lichess.ndjson").trimEnd();
    const f = jest.fn(async () => streamRes(text, 1000));
    const games = await fetchYear("lichess", "me", () => {}, f as never);
    expect(games).toHaveLength(3);
  });

  test("lichess drops aborted and variants", async () => {
    const f = jest.fn(async () => streamRes(read("lichess.ndjson"), 500));
    const refs = (await fetchYear("lichess", "me", () => {}, f as never)).map((g) => g.ref);
    for (const r of ["aborted1", "nostart1", "crazy123"]) expect(refs).not.toContain(r);
  });

  test("lichess drops ai and anonymous opponents", async () => {
    const f = jest.fn(async () => streamRes(read("lichess.ndjson"), 500));
    const refs = (await fetchYear("lichess", "me", () => {}, f as never)).map((g) => g.ref);
    expect(refs).not.toContain("vsai1234");
    expect(refs).not.toContain("anon1234");
  });

  test("lichess 404 not found, 429 rate limited", async () => {
    const f404 = jest.fn(async () => streamRes("", 10, 404));
    await expect(fetchYear("lichess", "me", () => {}, f404 as never)).rejects.toBeInstanceOf(WrappedNotFound);
    const f429 = jest.fn(async () => streamRes("", 10, 429));
    await expect(fetchYear("lichess", "me", () => {}, f429 as never)).rejects.toBeInstanceOf(WrappedRateLimited);
  });

  test("progress reports running count", async () => {
    const seen: FetchProgress[] = [];
    const f = chesscomFetch();
    await fetchYear("chesscom", "me", (p) => seen.push(p), f as never);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((p) => p.phase === "fetch")).toBe(true);
    const counts = seen.map((p) => p.games);
    expect([...counts].sort((a, b) => a - b)).toEqual(counts);
    expect(counts[counts.length - 1]).toBe(4);
  });

  test("lichess eta reported past 1500 games", async () => {
    const line = (i: number) =>
      JSON.stringify({
        id: `g${String(i).padStart(7, "0")}`, rated: true, variant: "standard", speed: "blitz", status: "resign",
        lastMoveAt: 1790000000000 + i,
        players: { white: { user: { name: "Me", id: "me" }, rating: 1500 }, black: { user: { name: "R", id: "r" }, rating: 1500 } },
        winner: "white", pgn: "1. e4 e5 1-0",
      });
    const text = Array.from({ length: 1600 }, (_, i) => line(i)).join("\n") + "\n";
    const f = jest.fn(async (url: string) =>
      url.includes("/api/user/") ? jsonRes({ count: { all: 5000 } }) : streamRes(text, 20000),
    );
    const seen: FetchProgress[] = [];
    await fetchYear("lichess", "me", (p) => seen.push(p), f as never);
    const last = seen[seen.length - 1];
    expect(last.games).toBe(1600);
    expect(last.etaSeconds).toBeCloseTo((5000 - 1600) / 25, 0);
    expect(seen[0].etaSeconds).toBeUndefined();
  });
});
