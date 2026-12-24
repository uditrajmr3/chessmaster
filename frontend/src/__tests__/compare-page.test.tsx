/**
 * /chess-com-game-review-alternative: server-rendered comparison table and a
 * FAQPage JSON-LD block; en-only (no hreflang alternates for hi/gu).
 */
import React from "react";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("next-intl/server", () => ({ setRequestLocale: jest.fn() }));
jest.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
jest.mock("@/components/seo/RelatedTools", () => ({ __esModule: true, default: () => null }));

import Page, { metadata } from "@/app/(public)/[locale]/chess-com-game-review-alternative/page";

describe("compare page", () => {
  it("renders H1, the comparison table and FAQPage JSON-LD", async () => {
    const ui = await Page({ params: Promise.resolve({ locale: "en" }) });
    const { container } = render(ui);
    expect(container.querySelector("h1")?.textContent).toBe(
      "A free alternative to Chess.com Game Review",
    );
    expect(container.querySelectorAll("table tbody tr")).toHaveLength(9);
    expect(container.querySelectorAll("table thead th")).toHaveLength(5);
    const ld = container.querySelector('script[type="application/ld+json"]');
    const data = JSON.parse(ld!.textContent!);
    expect(data["@type"]).toBe("FAQPage");
    expect(data.mainEntity).toHaveLength(5);
    expect(container.textContent).toContain("Competitor details checked December 2026");
  });

  it("is canonical to the English URL with no hreflang languages", () => {
    expect(metadata.alternates).toEqual({ canonical: "/chess-com-game-review-alternative" });
  });
});
