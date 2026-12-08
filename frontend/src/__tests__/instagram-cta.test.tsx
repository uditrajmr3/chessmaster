/** Instagram CTA: correct href/UTM, message key in all locales, consent-gated analytics. */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import InstagramLink from "@/components/InstagramLink";
import { instagramHref } from "@/lib/instagram";

const en = require("@/messages/en.json");
const hi = require("@/messages/hi.json");
const gu = require("@/messages/gu.json");

function Cta() {
  const t = useTranslations("gameDetail");
  return (
    <p>
      {t.rich("instagramCta", {
        handle: (c) => <InstagramLink placement="game_review">{c}</InstagramLink>,
      })}
    </p>
  );
}

beforeEach(() => {
  document.cookie = "ci_consent=; Max-Age=0; Path=/";
  delete (window as unknown as Record<string, unknown>).gtag;
});

describe("instagram CTA", () => {
  it("renders the handle as a link with game_review UTM", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Cta />
      </NextIntlClientProvider>,
    );
    const a = screen.getByRole("link", { name: "@vaani.checkmate" });
    expect(a).toHaveAttribute(
      "href",
      "https://www.instagram.com/vaani.checkmate/?utm_source=chessint&utm_medium=game_review",
    );
    expect(a).toHaveAttribute("target", "_blank");
    expect(a).toHaveAttribute("rel", "noopener");
  });

  it("footer href uses footer UTM", () => {
    expect(instagramHref("footer")).toContain("utm_medium=footer");
  });

  it("key exists in all locales with the handle tag and untranslated handle", () => {
    for (const m of [en, hi, gu]) {
      expect(m.gameDetail.instagramCta).toContain("<handle>@vaani.checkmate</handle>");
      expect(m.gameDetail.instagramCta).toContain("Instagram");
    }
  });

  it("fires instagram_click only with consent accepted", () => {
    const gtag = jest.fn();
    (window as unknown as Record<string, unknown>).gtag = gtag;
    render(<InstagramLink placement="footer">Instagram</InstagramLink>);
    fireEvent.click(screen.getByRole("link"));
    expect(gtag).not.toHaveBeenCalled();
    document.cookie = "ci_consent=accepted; Path=/";
    fireEvent.click(screen.getByRole("link"));
    expect(gtag).toHaveBeenCalledWith("event", "instagram_click", { placement: "footer" });
  });
});
