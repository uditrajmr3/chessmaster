import fixture from "../../../backend/tests/fixtures/accuracy_fixture.json";
import { gameAccuracy } from "@/lib/accuracy";

describe("accuracy parity with backend fixture", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const got = gameAccuracy(c.moves as never);
      if (c.expected === null) {
        expect(got).toBeNull();
      } else {
        expect(got).toBeCloseTo(c.expected as number, 9);
      }
    });
  }
});

describe("game accuracy stretch", () => {
  const m = (eval_before: number | null, eval_after: number | null) => ({
    eval_before,
    eval_after,
    is_player_move: 1,
  });

  it("clamps at 0", () => {
    expect(gameAccuracy([m(9000, -9000)])).toBe(0);
  });

  it("is null when every eval is null", () => {
    expect(gameAccuracy([m(null, 10), m(10, null)])).toBeNull();
  });

  it("is 100 for a perfect game", () => {
    expect(gameAccuracy([m(0, 0), m(50, 80)])).toBeCloseTo(100, 3);
  });

  it("stretches a mid value: mean 81.313 reads 60.757", () => {
    expect(gameAccuracy([m(0, -50)])).toBeCloseTo(60.757366, 5);
  });
});
