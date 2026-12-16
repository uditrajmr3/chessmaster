import { createElement, StrictMode, type ReactNode } from "react";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useWrapped, type WrappedDeps } from "@/lib/wrapped/useWrapped";
import { WrappedNotFound } from "@/lib/wrapped/fetch";
import type { GameRecord } from "@/lib/wrapped/fetch";
import type { MoveOfYear, WrappedPayload, WrappedRecord } from "@/lib/wrapped/types";

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const HOUR = 3600_000;

function game(result: "win" | "loss" = "win"): GameRecord {
  return {
    ref: "g1", url: "u", endMs: NOW - HOUR, timeClass: "blitz", rated: true, color: "white",
    result, byMate: false, plies: 40, userRating: 1500, oppName: "foe", oppRating: 1600,
    opening: "Italian Game", pgn: "1. e4 e5",
  };
}
const MOVE: MoveOfYear = {
  kind: "brilliant", gameRef: "g1", ply: 10, san: "Qxh6+", fenBefore: "f",
  opponent: "foe", opponentRating: 1600, date: "2026-12-19", timeClass: "blitz", archive: null,
};
function rec(updatedMs: number, status: WrappedRecord["status"] = "stats_only"): WrappedRecord {
  return {
    payload: { v: 1, platform: "lichess", username: "alice", move: null } as unknown as WrappedPayload,
    status, updated_at: new Date(updatedMs).toISOString(),
  };
}

type ApiMocks = { getWrapped: jest.Mock; putStats: jest.Mock; putMove: jest.Mock };
function makeDeps(over: Partial<Omit<WrappedDeps, "api">> & { api?: Partial<ApiMocks> } = {}) {
  const engine = { init: jest.fn().mockResolvedValue(undefined), analyse: jest.fn(), quit: jest.fn() };
  const api: ApiMocks = {
    getWrapped: jest.fn().mockResolvedValue(null),
    putStats: jest.fn().mockResolvedValue("ok"),
    putMove: jest.fn().mockResolvedValue("ok"),
    ...over.api,
  };
  const { api: _a, ...rest } = over;
  void _a;
  const deps: WrappedDeps = {
    api,
    fetchYear: jest.fn().mockResolvedValue([game(), game("loss")]),
    createEngine: jest.fn(() => engine),
    findCandidates: jest.fn(() => [{ id: 1 }, { id: 2 }] as never),
    pickMoveOfYear: jest.fn().mockResolvedValue(MOVE),
    now: () => NOW,
    track: jest.fn(),
    ...rest,
  };
  return { deps, api, engine };
}

describe("useWrapped orchestrator", () => {
  test("existing record renders without fetch", async () => {
    const { deps, api } = makeDeps({ api: { getWrapped: jest.fn().mockResolvedValue(rec(NOW - HOUR)) } });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(deps.fetchYear).not.toHaveBeenCalled();
    expect(api.putStats).not.toHaveBeenCalled();
    expect(result.current.record).not.toBeNull();
  });

  test("generate saves stats then move", async () => {
    const { deps, api } = makeDeps();
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(api.putMove).toHaveBeenCalled());
    expect(api.putStats).toHaveBeenCalledTimes(1);
    expect(api.putStats.mock.invocationCallOrder[0]).toBeLessThan(api.putMove.mock.invocationCallOrder[0]);
    expect(api.putMove.mock.calls[0][2]).toEqual(MOVE);
    await waitFor(() => expect(result.current.record?.payload.move).toEqual(MOVE));
    expect(result.current.state).toBe("ready");
    expect(result.current.linkSaved).toBe(true);
  });

  test("conflict refetches and renders", async () => {
    const server = rec(NOW - HOUR, "complete");
    const getWrapped = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(server);
    const { deps, api } = makeDeps({ api: { getWrapped, putStats: jest.fn().mockResolvedValue("conflict") } });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(getWrapped).toHaveBeenCalledTimes(2);
    expect(result.current.record).toEqual(server);
    expect(result.current.linkSaved).toBe(true);
    expect(api.putMove).not.toHaveBeenCalled();
  });

  test("engine failure still ready with null move", async () => {
    const { deps, api } = makeDeps({ pickMoveOfYear: jest.fn().mockRejectedValue(new Error("boom")) });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(deps.pickMoveOfYear).toHaveBeenCalled());
    await waitFor(() => expect(result.current.engineRunning).toBe(false));
    expect(result.current.state).toBe("ready");
    expect(result.current.record?.payload.move).toBeNull();
    expect(api.putMove).not.toHaveBeenCalled();
  });

  test("notfound state", async () => {
    const { deps, api } = makeDeps({ fetchYear: jest.fn().mockRejectedValue(new WrappedNotFound("x")) });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.state).toBe("notfound"));
    expect(api.putStats).not.toHaveBeenCalled();
  });

  test("empty year saves nothing", async () => {
    const { deps, api } = makeDeps({ fetchYear: jest.fn().mockResolvedValue([]) });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.state).toBe("empty"));
    expect(api.putStats).not.toHaveBeenCalled();
    expect(api.putMove).not.toHaveBeenCalled();
  });

  test("canRefresh only after 24h, and refresh regenerates", async () => {
    const fresh = makeDeps({ api: { getWrapped: jest.fn().mockResolvedValue(rec(NOW - 23 * HOUR)) } });
    const a = renderHook(() => useWrapped("lichess", "alice", fresh.deps));
    await waitFor(() => expect(a.result.current.state).toBe("ready"));
    expect(a.result.current.canRefresh).toBe(false);

    const old = makeDeps({ api: { getWrapped: jest.fn().mockResolvedValue(rec(NOW - 25 * HOUR)) } });
    const b = renderHook(() => useWrapped("lichess", "alice", old.deps));
    await waitFor(() => expect(b.result.current.state).toBe("ready"));
    expect(b.result.current.canRefresh).toBe(true);
    expect(old.deps.fetchYear).not.toHaveBeenCalled();
    act(() => b.result.current.refresh());
    await waitFor(() => expect(old.deps.fetchYear).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(old.api.putStats).toHaveBeenCalledTimes(1));
  });

  test("refresh keeps the saved move and skips the engine", async () => {
    const saved = rec(NOW - 25 * HOUR, "complete");
    saved.payload = { ...saved.payload, move: MOVE };
    const { deps, api } = makeDeps({
      api: { getWrapped: jest.fn().mockResolvedValue(saved), putStats: jest.fn().mockResolvedValue("ok") },
    });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    act(() => result.current.refresh());
    await waitFor(() => expect(api.putStats).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    await waitFor(() => expect(result.current.engineRunning).toBe(false));
    expect(deps.pickMoveOfYear).not.toHaveBeenCalled();
    expect(deps.createEngine).not.toHaveBeenCalled();
    expect(api.putMove).not.toHaveBeenCalled();
    expect(result.current.record?.payload.move).toEqual(MOVE);
    expect(result.current.record?.status).toBe("complete");
  });

  test("move conflict refetches the server record without an error", async () => {
    const serverMove: MoveOfYear = { ...MOVE, san: "Nf3", ply: 3 };
    const server = rec(NOW - HOUR, "complete");
    server.payload = { ...server.payload, move: serverMove };
    const getWrapped = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(server);
    const { deps, api } = makeDeps({ api: { getWrapped, putMove: jest.fn().mockResolvedValue("conflict") } });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(api.putMove).toHaveBeenCalled());
    await waitFor(() => expect(result.current.record?.payload.move).toEqual(serverMove));
    expect(getWrapped).toHaveBeenCalledTimes(2);
    expect(result.current.record?.status).toBe("complete");
    expect(deps.track).not.toHaveBeenCalledWith("move_rejected");
    await waitFor(() => expect(result.current.engineRunning).toBe(false));
  });

  test("limited still renders local record", async () => {
    const { deps, api } = makeDeps({ api: { putStats: jest.fn().mockResolvedValue("limited") } });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.record?.payload.totals.games).toBe(2);
    expect(result.current.linkSaved).toBe(false);
    expect(deps.track).toHaveBeenCalledWith("save_limited");
    await waitFor(() => expect(result.current.record?.payload.move).toEqual(MOVE));
    expect(api.putMove).not.toHaveBeenCalled();
  });

  test("engine running flag during pass", async () => {
    let release!: (m: MoveOfYear | null) => void;
    const pick = jest.fn(() => new Promise<MoveOfYear | null>((r) => { release = r; }));
    const { deps, engine } = makeDeps({ pickMoveOfYear: pick as never });
    const { result } = renderHook(() => useWrapped("lichess", "alice", deps));
    await waitFor(() => expect(result.current.engineRunning).toBe(true));
    expect(result.current.state).toBe("ready");
    expect(result.current.record?.payload.move).toBeNull();
    expect(result.current.progress.engineTotal).toBe(2);
    await act(async () => { release(MOVE); });
    await waitFor(() => expect(result.current.engineRunning).toBe(false));
    expect(engine.quit).toHaveBeenCalled();
  });

  test("unmount aborts fetch and engine; strict mode starts one generation", async () => {
    let sig: AbortSignal | undefined;
    const fetchYear = jest.fn((_p, _u, _cb, _f, opts) => {
      sig = opts.signal;
      return new Promise<GameRecord[]>(() => {});
    });
    const { deps, api } = makeDeps({ fetchYear: fetchYear as never });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(StrictMode, null, children);
    const { unmount } = renderHook(() => useWrapped("lichess", "alice", deps), { wrapper });
    await waitFor(() => expect(fetchYear).toHaveBeenCalled());
    expect(fetchYear).toHaveBeenCalledTimes(1);
    expect(api.getWrapped).toHaveBeenCalledTimes(1);
    expect(sig?.aborted).toBe(false);
    unmount();
    expect(sig?.aborted).toBe(true);
  });
});
