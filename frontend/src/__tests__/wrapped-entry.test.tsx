import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { NextIntlClientProvider } from "next-intl";

const en = require("@/messages/en.json");
const r = (ui: React.ReactElement) =>
  render(<NextIntlClientProvider locale="en" messages={en}>{ui}</NextIntlClientProvider>);

const push = jest.fn();
jest.mock("next-intl", () => {
  const msgs = require("@/messages/en.json");
  const get = (ns: string | undefined, key: string): string => {
    const node = [...(ns ? ns.split(".") : []), ...key.split(".")].reduce(
      (o: any, k: string) => (o == null ? undefined : o[k]), msgs);
    return typeof node === "string" ? node : key;
  };
  return {
    __esModule: true,
    useTranslations: (ns?: string) => (key: string) => get(ns, key),
    useLocale: () => "en",
    NextIntlClientProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});
jest.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
  useRouter: () => ({ push }),
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("next/dynamic", () => () => () => null);
jest.mock("@/components/LanguageSwitcher", () => () => null);
jest.mock("@/components/landing/HeroPreview", () => () => null);
jest.mock("@/components/landing/ComparisonSection", () => () => null);
jest.mock("@/components/landing/FeaturesSection", () => () => null);
jest.mock("@/components/landing/HowItWorksSection", () => () => null);
jest.mock("@/components/landing/SampleReportSection", () => () => null);
jest.mock("@/components/landing/FaqSection", () => () => null);
jest.mock("@/components/landing/LandingBackground", () => () => null);
jest.mock("@/components/landing/ChessDivider", () => () => null);
jest.mock("@/components/landing/ChessTickerRibbon", () => () => null);
jest.mock("@/components/landing/ChessQuoteBanner", () => () => null);
jest.mock("@/components/landing/useScrollReveal", () => ({ useScrollReveal: () => {} }));
jest.mock("@/components/ui/ScrollFloat", () => ({ children }: { children: React.ReactNode }) => <div>{children}</div>);
jest.mock("@/components/legal/LegalLinks", () => () => null);

import Landing from "@/components/Landing";
import FooterCtaSection from "@/components/landing/FooterCtaSection";
import WrappedEntry from "@/components/wrapped/WrappedEntry";

beforeEach(() => {
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  push.mockClear();
  document.cookie = "ci_consent=; Max-Age=0; Path=/";
  delete (window as unknown as Record<string, unknown>).gtag;
});

describe("wrapped entry points", () => {
  it("test_landing_has_wrapped_cta_href", () => {
    r(<Landing />);
    const cta = screen.getByRole("link", { name: "Your 2026 Wrapped →" });
    expect(cta).toHaveAttribute("href", "/wrapped");
    // The primary CTA stays; nav also links Wrapped.
    expect(screen.getAllByRole("link", { name: "Wrapped" }).some((a) => a.getAttribute("href") === "/wrapped")).toBe(true);
  });

  it("fires consent-gated wrapped_entry_click with source", () => {
    const gtag = jest.fn();
    (window as unknown as Record<string, unknown>).gtag = gtag;
    r(<Landing />);
    fireEvent.click(screen.getByRole("link", { name: "Your 2026 Wrapped →" }));
    expect(gtag).not.toHaveBeenCalled();
    document.cookie = "ci_consent=accepted; Path=/";
    fireEvent.click(screen.getByRole("link", { name: "Your 2026 Wrapped →" }));
    expect(gtag).toHaveBeenCalledWith("event", "wrapped_entry_click", { source: "landing" });
  });

  it("test_footer_has_removal_link", () => {
    r(<FooterCtaSection />);
    expect(screen.getByRole("link", { name: "Remove a Wrapped" })).toHaveAttribute(
      "href",
      "/contact?topic=wrapped-removal",
    );
  });
});

describe("WrappedEntry form", () => {
  it("test_entry_form_routes_to_permalink", () => {
    r(<WrappedEntry />);
    fireEvent.change(screen.getByLabelText("Your username"), { target: { value: " Hikaru " } });
    fireEvent.click(screen.getByRole("button", { name: "Show my Wrapped" }));
    expect(push).toHaveBeenCalledWith("/wrapped/chesscom/hikaru");
  });

  it("test_entry_rejects_bad_username_inline", () => {
    r(<WrappedEntry />);
    fireEvent.change(screen.getByLabelText("Your username"), { target: { value: "a b!" } });
    fireEvent.click(screen.getByRole("button", { name: "Show my Wrapped" }));
    expect(push).not.toHaveBeenCalled();
    expect(within(document.body).getByRole("alert")).toHaveTextContent(/Usernames use letters/);
  });
});
