import { keyStep } from "@/lib/gameReview";

function press(key: string, target: EventTarget = document.body, mods: Partial<KeyboardEvent> = {}) {
  return keyStep({ key, target, ctrlKey: false, metaKey: false, altKey: false, ...mods });
}

function el(html: string): Element {
  document.body.innerHTML = html;
  return document.querySelector("[data-t]")!;
}

describe("keyStep", () => {
  it("maps the navigation keys", () => {
    expect(press("ArrowLeft")).toBe("prev");
    expect(press("ArrowRight")).toBe("next");
    expect(press("Home")).toBe("start");
    expect(press("End")).toBe("end");
    expect(press("a")).toBeNull();
  });

  it("steps from a focused button or the window", () => {
    expect(press("ArrowRight", el("<button data-t>x</button>"))).toBe("next");
    expect(press("ArrowRight", window)).toBe("next");
  });

  it.each([
    "<input data-t>",
    "<textarea data-t></textarea>",
    "<select data-t></select>",
    "<div data-t contenteditable></div>",
    '<div contenteditable="true"><span data-t>x</span></div>',
  ])("leaves the keys to %s", (html) => {
    const target = el(html);
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) expect(press(key, target)).toBeNull();
  });

  it("ignores contenteditable=false", () => {
    expect(press("End", el('<div data-t contenteditable="false"></div>'))).toBe("end");
  });

  it.each(["ctrlKey", "metaKey", "altKey"])("leaves %s shortcuts to the browser", (mod) => {
    expect(press("ArrowLeft", document.body, { [mod]: true })).toBeNull();
  });
});
