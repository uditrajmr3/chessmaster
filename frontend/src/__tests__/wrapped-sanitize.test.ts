/** @jest-environment node */
import { isValidUsername, sanitizeOpeningName } from "@/lib/wrapped/sanitize";

describe("sanitizeOpeningName", () => {
  it("keeps allowed characters, including & and +", () => {
    expect(sanitizeOpeningName("Queen's Gambit: Accepted (A+B) & C/D, e.g.")).toBe(
      "Queen's Gambit: Accepted (A+B) & C/D, e.g.",
    );
    expect(sanitizeOpeningName("Caro’Kann Defence")).toBe("Caro’Kann Defence");
    expect(sanitizeOpeningName("Réti Opening")).toBe("Réti Opening");
  });

  it("replaces disallowed characters with a space, collapses and trims", () => {
    expect(sanitizeOpeningName("  <Sicilian>=Defense;  ")).toBe("Sicilian Defense");
    expect(sanitizeOpeningName("A×B @ C")).toBe("A B C");
    expect(sanitizeOpeningName("Böhm")).toBe("Böhm");
    expect(sanitizeOpeningName("Łódź")).toBe("ód");
  });

  it("returns null for empty or link-shaped results", () => {
    expect(sanitizeOpeningName("")).toBeNull();
    expect(sanitizeOpeningName("<<<>>>")).toBeNull();
    expect(sanitizeOpeningName("Visit example.com now")).toBeNull();
    expect(sanitizeOpeningName("go to www.x")).toBeNull();
    expect(sanitizeOpeningName("http://x")).toBeNull();
    expect(sanitizeOpeningName("chess.io")).toBeNull();
  });

  it("cuts to 80 chars and re-trims", () => {
    const long = "A".repeat(100);
    expect(sanitizeOpeningName(long)).toBe("A".repeat(80));
    const spaced = "A".repeat(79) + " " + "B".repeat(20);
    expect(sanitizeOpeningName(spaced)).toBe("A".repeat(79));
  });
});

describe("isValidUsername", () => {
  it("mirrors the server username pattern", () => {
    expect(isValidUsername("Magnus_C-1")).toBe(true);
    expect(isValidUsername(" ab ")).toBe(true);
    expect(isValidUsername("a")).toBe(false);
    expect(isValidUsername("bad name")).toBe(false);
    expect(isValidUsername("x".repeat(51))).toBe(false);
  });
});
