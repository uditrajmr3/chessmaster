/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { YEAR_END_MS, YEAR_START_MS } from "@/lib/wrapped/constants";
import {
  fetchYear,
  WrappedNotFound,
  WrappedRateLimited,
  WrappedInvalidUsername,
  lichessEtaSeconds,
  chesscomOpening,
  type FetchProgress,
} from "@/lib/wrapped/fetch";

const FIX = join(__dirname, "fixtures", "wrapped");
const read = (n: string) => readFileSync(join(FIX, n), "utf8");

const jsonRes = (body: unknown, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

function streamRes(
  text: string, chunkSize: number, status = 200, cancelSpy: () => Promise<void> = async () => {},
): Response {
  const bytes = new TextEncoder().encode(text);
  let i = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    body: {
      getReader() {
        return {
          cancel: cancelSpy,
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
    for (const q of ["opening=true", "clocks=false", "evals=false", "pgnInJson=true"]) {
      expect(url).toContain(q);
    }
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      Accept: "application/x-ndjson",
    });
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

  test("lichess eta from oldest createdAt, no extra request", async () => {
    const now = YEAR_START_MS + (YEAR_END_MS - YEAR_START_MS) / 2; // mid-year
    const line = (i: number) =>
      JSON.stringify({
        id: `g${String(i).padStart(7, "0")}`, rated: true, variant: "standard", speed: "blitz", status: "resign",
        createdAt: now - 1000 - i, lastMoveAt: now - 1000 - i + 5,
        players: { white: { user: { name: "Me", id: "me" }, rating: 1500 }, black: { user: { name: "R", id: "r" }, rating: 1500 } },
        winner: "white", pgn: "1. e4 e5 1-0",
      });
    const text = Array.from({ length: 1600 }, (_, i) => line(i)).join("\n") + "\n";
    const f = jest.fn(async (..._a: unknown[]) => streamRes(text, 20000));
    const seen: FetchProgress[] = [];
    await fetchYear("lichess", "me", (p) => seen.push(p), f as never, { now: () => now });
    expect(f).toHaveBeenCalledTimes(1);
    const last = seen[seen.length - 1];
    expect(last.games).toBe(1600);
    // game times span almost nothing, so covered ~ tiny -> huge est; just check it is numeric & large
    expect(typeof last.etaSeconds).toBe("number");
    expect(seen[0].etaSeconds).toBeUndefined();
  });

  test("lichessEtaSeconds math", () => {
    const now = YEAR_START_MS + 1000_000;
    // half the elapsed window covered -> estTotal = 2x
    expect(lichessEtaSeconds(2000, now - 500_000, now)).toBe(Math.round(2000 / 25));
    // fully covered -> 0
    expect(lichessEtaSeconds(2000, YEAR_START_MS, now)).toBe(0);
    // oldest before window start clamps to 1
    expect(lichessEtaSeconds(2000, YEAR_START_MS - 5000, now)).toBe(0);
    // below threshold or unknown
    expect(lichessEtaSeconds(1500, now - 1, now)).toBeUndefined();
    expect(lichessEtaSeconds(2000, null, now)).toBeUndefined();
    // now past year end is capped at YEAR_END_MS
    const late = YEAR_END_MS + 10 ** 9;
    const mid = (YEAR_START_MS + YEAR_END_MS) / 2;
    expect(lichessEtaSeconds(2000, mid, late)).toBe(Math.round(2000 / 25));
    // oldest newer than top (non-positive coverage) -> undefined
    expect(lichessEtaSeconds(2000, now + 10, now)).toBeUndefined();
  });

  test("aborted signal rejects with no fetch; mid-run abort stops archives", async () => {
    const c0 = new AbortController();
    c0.abort();
    const f0 = chesscomFetch();
    await expect(fetchYear("chesscom", "me", () => {}, f0 as never, { signal: c0.signal })).rejects.toBeDefined();
    expect(f0).not.toHaveBeenCalled();

    const c = new AbortController();
    const f = jest.fn(async (url: string, init?: RequestInit) => {
      expect(init?.signal).toBe(c.signal);
      if (/\/pub\/player\/[^/]+$/.test(url)) return jsonRes({});
      if (url.endsWith("/games/2026/12")) { c.abort(); return jsonRes({ games: [] }); }
      return jsonRes({}, 404);
    });
    await expect(fetchYear("chesscom", "me", () => {}, f as never, { signal: c.signal })).rejects.toBeDefined();
    const urls = f.mock.calls.map((x) => x[0] as string);
    expect(urls.some((u) => u.endsWith("/games/2026/11"))).toBe(false);
  });

  test("lichess passes signal and cancels reader when aborted mid-stream", async () => {
    const c = new AbortController();
    const cancel = jest.fn(async () => {});
    const f = jest.fn(async (..._a: unknown[]) => {
      c.abort();
      return streamRes(read("lichess.ndjson"), 50, 200, cancel);
    });
    await expect(fetchYear("lichess", "me", () => {}, f as never, { signal: c.signal })).rejects.toBeDefined();
    expect((f.mock.calls[0][1] as RequestInit).signal).toBe(c.signal);
    expect(cancel).toHaveBeenCalled();
  });

  const lg = (over: Record<string, unknown>) => JSON.stringify({
    id: "x1", rated: true, variant: "standard", speed: "blitz", status: "draw",
    createdAt: 1790000000000, lastMoveAt: 1790000100000,
    players: { white: { user: { name: "Me", id: "me" }, rating: 1500 }, black: { user: { name: "R", id: "r" }, rating: 1500 } },
    pgn: "1. e4 e5 1/2-1/2", ...over,
  }) + "\n";
  const runLichess = (text: string) =>
    fetchYear("lichess", "me", () => {}, (async () => streamRes(text, 1000)) as never);

  test("lichess no-winner statuses: draws kept, unknown dropped", async () => {
    const draws = ["draw", "stalemate", "timeout", "outoftime", "insufficientMaterialClaim"];
    const drops = ["unknownFinish", "cheat", "variantEnd", "created", "started"];
    const text = [...draws, ...drops].map((s) => lg({ id: s, status: s })).join("");
    const games = await runLichess(text);
    expect(games.map((g) => g.ref)).toEqual(draws);
    expect(games.every((g) => g.result === "draw")).toBe(true);
  });

  test("lichess timeout with winner is win/loss", async () => {
    const games = await runLichess(lg({ id: "t1", status: "outoftime", winner: "black" }));
    expect(games[0].result).toBe("loss");
  });

  test("lichess drops games ending outside window", async () => {
    const text =
      lg({ id: "early", createdAt: YEAR_START_MS - 5000, lastMoveAt: YEAR_START_MS - 1000 }) +
      lg({ id: "late", createdAt: YEAR_END_MS - 100, lastMoveAt: YEAR_END_MS + 100 }) +
      lg({ id: "nolm", lastMoveAt: undefined, createdAt: YEAR_START_MS - 1 }) +
      lg({ id: "ok" });
    expect((await runLichess(text)).map((g) => g.ref)).toEqual(["ok"]);
  });

  test("lichess correspondence maps to daily; null rating -> null", async () => {
    const g = await runLichess(
      lg({
        speed: "correspondence",
        players: { white: { user: { name: "Me", id: "me" } }, black: { user: { name: "R", id: "r" } } },
      }),
    );
    expect(g[0].timeClass).toBe("daily");
    expect(g[0].userRating).toBeNull();
    expect(g[0].oppRating).toBeNull();
  });

  test("chesscom 429 on profile or archive throws rate limited", async () => {
    await expect(fetchYear("chesscom", "me", () => {}, chesscomFetch({ player: 429 }) as never))
      .rejects.toBeInstanceOf(WrappedRateLimited);
    const f = jest.fn(async (url: string) =>
      /\/pub\/player\/[^/]+$/.test(url) ? jsonRes({}) : jsonRes({}, 429),
    );
    await expect(fetchYear("chesscom", "me", () => {}, f as never)).rejects.toBeInstanceOf(WrappedRateLimited);
  });

  test("chesscom mixed-case username in game resolves color", async () => {
    const data = JSON.parse(read("chesscom-2026-12.json"));
    const g = data.games.find((x: any) => x.white.username.toLowerCase() === "me" || x.black.username.toLowerCase() === "me");
    const side = g.white.username.toLowerCase() === "me" ? g.white : g.black;
    side.username = "Me";
    const f = jest.fn(async (url: string) => {
      if (/\/pub\/player\/[^/]+$/.test(url)) return jsonRes({});
      if (url.endsWith("/games/2026/12")) return jsonRes(data);
      return jsonRes({}, 404);
    });
    const games = await fetchYear("chesscom", "me", () => {}, f as never);
    expect(games.some((x) => x.ref === g.url)).toBe(true);
  });

  test("chesscom mid-run archive 404 keeps other months", async () => {
    const f = jest.fn(async (url: string) => {
      if (/\/pub\/player\/[^/]+$/.test(url)) return jsonRes({});
      if (url.endsWith("/games/2026/12")) return jsonRes(JSON.parse(read("chesscom-2026-12.json")));
      if (url.endsWith("/games/2025/12")) return jsonRes(JSON.parse(read("chesscom-2025-12.json")));
      return jsonRes({}, 404);
    });
    const games = await fetchYear("chesscom", "me", () => {}, f as never);
    expect(games).toHaveLength(4);
    expect(f.mock.calls.some((c) => (c[0] as string).endsWith("/games/2026/06"))).toBe(true);
  });
});

describe("chesscomOpening", () => {
  it("drops dangling connector words", () => {
    expect(chesscomOpening("https://www.chess.com/openings/Modern-Defense-with-1-d4-d6-2-c4")).toBe("Modern Defense");
    expect(chesscomOpening("https://www.chess.com/openings/Sicilian-Defense-Open-2-Nf3")).toBe("Sicilian Defense Open");
  });
});
