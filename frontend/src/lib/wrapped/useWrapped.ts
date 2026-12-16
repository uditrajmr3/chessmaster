"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Engine } from "../engine";
import { readConsent } from "../consent";
import * as realApi from "./api";
import { findCandidates, pickMoveOfYear } from "./brilliant";
import {
  fetchYear as realFetchYear, WrappedInvalidUsername, WrappedNotFound, WrappedRateLimited,
  type GameRecord,
} from "./fetch";
import { computeStats } from "./stats";
import type { MoveOfYear, Platform, WrappedPayload, WrappedRecord } from "./types";

export type WrappedState =
  | "loading" | "fetching" | "engine" | "ready" | "empty"
  | "notfound" | "limited" | "blocked" | "error";

export interface WrappedProgress {
  games: number; engineDone: number; engineTotal: number; etaSeconds?: number;
}

export interface EngineLike {
  init(): Promise<void>;
  analyse: Engine["analyse"];
  quit(): void;
}

export interface WrappedDeps {
  api: Pick<typeof realApi, "getWrapped" | "putStats" | "putMove">;
  fetchYear: typeof realFetchYear;
  createEngine: () => EngineLike;
  findCandidates: typeof findCandidates;
  pickMoveOfYear: typeof pickMoveOfYear;
  now: () => number;
  track: (kind: string) => void;
}

function trackWrappedError(kind: string): void {
  if (typeof window === "undefined" || readConsent() !== "accepted") return;
  const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", "wrapped_error", { kind });
}

const defaultDeps: WrappedDeps = {
  api: realApi,
  fetchYear: realFetchYear,
  createEngine: () => new Engine(),
  findCandidates,
  pickMoveOfYear,
  now: () => Date.now(),
  track: trackWrappedError,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function resolveTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

export interface UseWrappedResult {
  state: WrappedState;
  progress: WrappedProgress;
  record: WrappedRecord | null;
  wins: GameRecord[];
  refresh(): void;
  canRefresh: boolean;
  engineRunning: boolean;
  linkSaved: boolean;
}

const EMPTY_PROGRESS: WrappedProgress = { games: 0, engineDone: 0, engineTotal: 0 };

export function useWrapped(
  platform: Platform, username: string, depsOverride?: Partial<WrappedDeps>,
): UseWrappedResult {
  const [state, setState] = useState<WrappedState>("loading");
  const [progress, setProgress] = useState<WrappedProgress>(EMPTY_PROGRESS);
  const [record, setRecord] = useState<WrappedRecord | null>(null);
  const [wins, setWins] = useState<GameRecord[]>([]);
  const [engineRunning, setEngineRunning] = useState(false);
  const [linkSaved, setLinkSaved] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Latest deps without re-triggering the effect when a test passes a fresh object.
  const depsRef = useRef<WrappedDeps>({ ...defaultDeps, ...depsOverride });
  depsRef.current = { ...defaultDeps, ...depsOverride };
  // true => the next effect run skips the initial GET and regenerates.
  const forceRef = useRef(false);
  const recordRef = useRef<WrappedRecord | null>(null);
  recordRef.current = record;

  useEffect(() => {
    const ctrl = new AbortController();
    const { signal } = ctrl;
    let engine: EngineLike | null = null;
    const alive = () => !signal.aborted;
    const force = forceRef.current;
    forceRef.current = false;

    async function generate(d: WrappedDeps, prev: WrappedRecord | null) {
      setState("fetching");
      setProgress(EMPTY_PROGRESS);
      let games: GameRecord[];
      try {
        games = await d.fetchYear(
          platform, username,
          (p) => { if (alive()) setProgress((cur) => ({ ...cur, games: p.games, etaSeconds: p.etaSeconds })); },
          undefined, { signal, now: d.now },
        );
      } catch (e) {
        if (!alive()) return;
        if (e instanceof WrappedNotFound || e instanceof WrappedInvalidUsername) setState("notfound");
        else if (e instanceof WrappedRateLimited) { d.track("fetch_limited"); setState("limited"); }
        else { d.track("fetch_error"); setState("error"); }
        return;
      }
      if (!alive()) return;
      if (games.length === 0) { setState("empty"); return; }

      const nowMs = d.now();
      const stats = computeStats(games, platform, username, resolveTz(), nowMs);
      const payload: WrappedPayload = { ...stats, move: null };
      const local: WrappedRecord = {
        payload, status: "stats_only", updated_at: new Date(nowMs).toISOString(),
      };
      const winGames = games.filter((g) => g.result === "win");

      let rec = local;
      let saved = true;
      try {
        const res = await d.api.putStats(platform, username, payload, signal);
        if (!alive()) return;
        if (res === "blocked") { setState("blocked"); return; }
        if (res === "ok" && prev?.payload.move) {
          // Server keeps the existing move on a stats re-PUT; mirror it locally.
          rec = { ...local, status: prev.status, payload: { ...payload, move: prev.payload.move } };
        }
        if (res === "conflict") {
          const existing = await d.api.getWrapped(platform, username, signal);
          if (!alive()) return;
          if (existing) rec = existing; else saved = false;
        } else if (res === "limited") {
          d.track("save_limited");
          saved = false;
        }
      } catch {
        if (!alive()) return;
        d.track("save_error");
        saved = false;
      }

      setWins(winGames);
      setRecord(rec);
      setLinkSaved(saved);
      setState("ready");
      if (rec.payload.move || rec.status === "complete") return;

      const cands = d.findCandidates(winGames);
      if (cands.length === 0) return;
      setProgress((cur) => ({ ...cur, engineDone: 0, engineTotal: cands.length }));
      setEngineRunning(true);
      let move: MoveOfYear | null = null;
      try {
        engine = d.createEngine();
        await engine.init();
        if (!alive()) return;
        move = await d.pickMoveOfYear(cands, engine, {
          now: d.now, tz: resolveTz(),
          onProgress: (done, total) => {
            if (alive()) setProgress((cur) => ({ ...cur, engineDone: done, engineTotal: total }));
          },
        });
      } catch {
        if (alive()) d.track("engine_error");
        move = null;
      } finally {
        try { engine?.quit(); } catch { /* worker already gone */ }
        engine = null;
      }
      if (!alive()) return;
      if (move) {
        const res = saved ? await d.api.putMove(platform, username, move, signal) : "ok";
        if (!alive()) return;
        if (res === "conflict") {
          try {
            const existing = await d.api.getWrapped(platform, username, signal);
            if (!alive()) return;
            if (existing) setRecord(existing);
          } catch {
            if (!alive()) return;
          }
        } else if (res === "ok") {
          const m = move;
          setRecord((cur) => cur && {
            ...cur, status: "complete", payload: { ...cur.payload, move: m },
          });
        } else {
          d.track("move_rejected");
        }
      }
      setEngineRunning(false);
    }

    async function run() {
      // Deferred one microtask: React strict mode mounts, cleans up and mounts again
      // synchronously, so the first (cancelled) pass never reaches the network.
      await Promise.resolve();
      if (!alive()) return;
      const d = depsRef.current;
      const prev = recordRef.current;
      setState("loading");
      setRecord(null);
      setWins([]);
      setProgress(EMPTY_PROGRESS);
      setEngineRunning(false);
      setLinkSaved(true);
      if (!force) {
        try {
          const existing = await d.api.getWrapped(platform, username, signal);
          if (!alive()) return;
          if (existing) { setRecord(existing); setState("ready"); return; }
        } catch {
          if (!alive()) return;
          d.track("load_error");
          setState("error");
          return;
        }
      }
      await generate(d, force ? prev : null);
      if (alive()) setEngineRunning(false);
    }

    void run();
    return () => {
      ctrl.abort();
      try { engine?.quit(); } catch { /* ignore */ }
    };
  }, [platform, username, refreshTick]);

  const canRefresh = record != null
    && depsRef.current.now() - new Date(record.updated_at).getTime() > DAY_MS;

  const refresh = useCallback(() => {
    forceRef.current = true;
    setRefreshTick((t) => t + 1);
  }, []);

  return { state, progress, record, wins, refresh, canRefresh, engineRunning, linkSaved };
}
