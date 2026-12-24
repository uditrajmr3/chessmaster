/** /wrapped: server-rendered explainer + FAQPage JSON-LD below the entry form. */
import React from "react";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom";
import en from "@/messages/en.json";

jest.mock("next-intl/server", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const m = require("@/messages/en.json") as { wrapped: { about: Record<string, string> } };
  return {
    setRequestLocale: jest.fn(),
    getTranslations: async () => (k: string) => m.wrapped.about[k] ?? k,
  };
});
jest.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a>,
}));
jest.mock("@/components/wrapped/WrappedEntry", () => ({ __esModule: true, default: () => <div data-testid="entry" /> }));

import Page from "@/app/(public)/[locale]/wrapped/page";

describe("wrapped page about section", () => {
  it("renders entry then FAQ + FAQPage JSON-LD", async () => {
    const ui = await Page({ params: Promise.resolve({ locale: "en" }) });
    const [entry, about] = (ui as React.ReactElement<{ children: React.ReactElement[] }>).props.children;
    expect((entry as React.ReactElement).type).toBeDefined();
    const About = (about as React.ReactElement<{ locale: string }>).type as (p: { locale: string }) => Promise<React.ReactElement>;
    const { container } = render(await About({ locale: "en" }));
    const ld = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity).toHaveLength(6);
    expect(ld.mainEntity[0].name).toBe("Is there a Chess.com Wrapped for 2026?");
    expect(container.querySelector('a[href="/contact?topic=wrapped-removal"]')).toBeInTheDocument();
    expect(container.querySelectorAll("dt")).toHaveLength(6);
  });
  it("has en keys for every question", () => {
    const a = en.wrapped.about as Record<string, string>;
    for (let n = 1; n <= 6; n++) { expect(a[`q${n}`]).toBeTruthy(); expect(a[`a${n}`]).toBeTruthy(); }
  });
});
