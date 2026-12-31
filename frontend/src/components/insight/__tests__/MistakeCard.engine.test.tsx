import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import MistakeCard, { type MistakeCardMistake } from "../MistakeCard";
import { createReviewEngine, withEngineTurn, REVIEW_IDLE_MS, type ReviewEngine } from "@/lib/reviewEngine";
import { Engine, type EvalResult } from "@/lib/engine";

jest.mock("@/lib/engine", () => ({ Engine: jest.fn() }));

jest.mock("@/components/TeachingBoard", () => ({
  __esModule: true,
  default: (p: { position: string; allowDragging?: boolean; onPieceDrop?: (f: string, t: string) => boolean }) => (
    <div data-testid="teaching-board" data-fen={p.position} data-drag={String(p.allowDragging)}>
      {["d2d4", "e2e4", "c2c4", "g1f3"].map((m) => (
        <button key={m} onClick={() => p.onPieceDrop?.(m.slice(0, 2), m.slice(2))}>
          {m}
        </button>
      ))}
    </div>
  ),
}));

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const mistake: MistakeCardMistake = {
  game_id: "g1",
  fen_before: START,
  move_uci: "e2e4",
  move_san: "e4",
  best_move_uci: "d2d4",
  best_move_san: "d4",
  eval_before: 50,
  eval_after: -250,
  centipawn_loss: 300,
  classification: "blunder",
  player_color: "white",
};

const flush = () => act(async () => {});
const feedback = () => screen.getByTestId("try-feedback");

/** Scores by move; a move without a score never answers. */
function fake(scores: Record<string, number | null>) {
  const search = jest.fn((_fen: string, uci: string): Promise<EvalResult | null> => {
    if (!(uci in scores)) return new Promise(() => {});
    const cp = scores[uci];
    return Promise.resolve(
      cp === null ? null : { scoreCp: cp, bestMoveUci: uci, pv: [uci, "d7d5", "c2c4", "e7e6", "b1c3", "g8f6"] },
    );
  });
  return { search } as ReviewEngine & { search: jest.Mock };
}

async function open(engine: ReviewEngine, onSolved?: (ok: boolean) => void) {
  const view = render(<MistakeCard mistake={mistake} defaultMode="try" engine={engine} onSolved={onSolved} />);
  await screen.findByTestId("teaching-board");
  return view;
}

describe("MistakeCard with an engine", () => {
  it("searches the best move as soon as try mode opens", async () => {
    const engine = fake({ d2d4: 30 });
    await open(engine);
    expect(engine.search).toHaveBeenCalledTimes(1);
    expect(engine.search.mock.calls[0].slice(0, 2)).toEqual([START, "d2d4"]);
  });

  it("accepts an equally good move and walks the engine line", async () => {
    const onSolved = jest.fn();
    await open(fake({ d2d4: 30, c2c4: 25 }), onSolved);
    fireEvent.click(screen.getByText("c2c4"));
    await flush();
    expect(feedback()).toHaveTextContent("That works too. The engine's first choice was d4.");
    expect(onSolved).toHaveBeenCalledWith(true);
    const steps = screen.getByTestId("engine-line").querySelectorAll("button");
    expect([...steps].map((b) => b.textContent)).toEqual(["1. d4", "d5", "2. c4", "e6", "3. Nc3"]);
    fireEvent.click(steps[1]);
    expect(steps[1]).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("teaching-board").dataset.fen).toContain("ppp1pppp/8/3p4/3P4");
  });

  it("rejects a clearly worse move and raises the hint level", async () => {
    await open(fake({ d2d4: 30, g1f3: -40 }));
    fireEvent.click(screen.getByText("g1f3"));
    await flush();
    expect(feedback()).toHaveTextContent("Not quite. Try again. Hint: move the ringed piece.");
    expect(screen.getByTestId("teaching-board").dataset.fen).toBe(START);
    expect(screen.queryByTestId("engine-line")).not.toBeInTheDocument();
  });

  it("does not search the move played in the game", async () => {
    const engine = fake({ d2d4: 30 });
    await open(engine);
    fireEvent.click(screen.getByText("e2e4"));
    expect(feedback()).toHaveTextContent("Not quite.");
    expect(engine.search).toHaveBeenCalledTimes(1);
  });

  it("locks while checking, gives up after 4 s without a hint, and drops the late answer", async () => {
    jest.useFakeTimers();
    let answer: (r: EvalResult) => void = () => {};
    const engine = fake({ d2d4: 30 });
    const scored = engine.search.getMockImplementation()!;
    engine.search.mockImplementation((f: string, u: string) =>
      u === "c2c4" ? new Promise((r) => (answer = r)) : scored(f, u),
    );
    await open(engine);
    fireEvent.click(screen.getByText("c2c4"));
    expect(feedback()).toHaveTextContent("Checking…");
    expect(screen.getByTestId("teaching-board").dataset.drag).toBe("false");
    expect(screen.getByRole("textbox")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Hint" })).toBeDisabled();
    act(() => void jest.advanceTimersByTime(4000));
    expect(feedback()).toHaveTextContent("Couldn't check that one in time.");
    expect(screen.getByRole("button", { name: "Show answer" })).toBeEnabled();
    await act(async () => answer({ scoreCp: 30, bestMoveUci: "c2c4" }));
    expect(feedback()).toHaveTextContent("Couldn't check that one in time.");
    jest.useRealTimers();
  });

  it("behaves as without an engine when the engine cannot answer", async () => {
    await open(fake({ d2d4: null, c2c4: null }));
    fireEvent.click(screen.getByText("c2c4"));
    await flush();
    expect(feedback()).toHaveTextContent("Not quite. Try again. Hint: move the ringed piece.");
  });

  it.each([
    ["checkmate", "6k1/5ppp/8/8/8/8/5PPP/R2R2K1 w - - 0 1", "a1a8", "d1d8"],
    ["draw", "7k/8/8/6Q1/8/8/8/K7 w - - 0 1", "g5h4", "g5g6"],
  ])("judges a %s without an engine search", async (kind, fen, best, move) => {
    const engine = fake({ [best]: kind === "draw" ? 900 : 10000 });
    render(
      <MistakeCard mistake={{ ...mistake, fen_before: fen, best_move_uci: best }} defaultMode="try" engine={engine} />,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: move } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await flush();
    expect(engine.search).toHaveBeenCalledTimes(1);
    expect(feedback()).toHaveTextContent(kind === "draw" ? "Not quite." : "That works too.");
  });
});

describe("review engine", () => {
  const EngineMock = Engine as unknown as jest.Mock;
  const worker = () => ({
    init: jest.fn(async () => {}),
    quit: jest.fn(),
    analyseOnly: jest.fn(async (): Promise<EvalResult> => ({ scoreCp: 1, bestMoveUci: "d2d4" })),
  });

  it("waits its turn, reuses one worker and quits it after a minute idle", async () => {
    jest.useFakeTimers();
    const w = worker();
    EngineMock.mockReset().mockImplementation(() => w);
    let release = () => {};
    const other = withEngineTurn(() => new Promise<void>((r) => (release = r)));
    const review = createReviewEngine();
    const first = review.search(START, "d2d4", () => true);
    const stale = review.search(START, "c2c4", () => false);
    await flush();
    expect(EngineMock).not.toHaveBeenCalled();
    release();
    await other;
    await expect(first).resolves.toMatchObject({ scoreCp: 1 });
    await expect(stale).resolves.toBeNull();
    expect(EngineMock).toHaveBeenCalledTimes(1);
    expect(w.analyseOnly).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(REVIEW_IDLE_MS);
    expect(w.quit).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("frees the turn when disposed during a search", async () => {
    const w = { ...worker(), analyseOnly: jest.fn(() => new Promise<EvalResult>(() => {})) };
    EngineMock.mockReset().mockImplementation(() => w);
    const review = createReviewEngine();
    const pending = review.search(START, "d2d4", () => true);
    await flush();
    review.dispose();
    await expect(pending).resolves.toBeNull();
    expect(w.quit).toHaveBeenCalled();
    await expect(withEngineTurn(async () => 1)).resolves.toBe(1);
  });
});
