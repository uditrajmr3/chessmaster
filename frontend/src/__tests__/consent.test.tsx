import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import Analytics from "@/components/Analytics";
import ConsentBanner from "@/components/ConsentBanner";
import { OPEN_CONSENT_EVENT, readConsent } from "@/lib/consent";

jest.mock("next/script", () => ({
  __esModule: true,
  default: ({ id, src }: { id?: string; src?: string }) => <div data-testid="gtag-script" data-id={id} data-src={src} />,
}));

const clearConsent = () => {
  document.cookie = "ci_consent=; Max-Age=0; Path=/";
};

beforeEach(() => {
  clearConsent();
  process.env.NEXT_PUBLIC_GA_ID = "G-TEST123";
});
afterAll(() => {
  delete process.env.NEXT_PUBLIC_GA_ID;
});

describe("analytics consent gating", () => {
  it("does not load gtag before a choice is made", () => {
    render(<Analytics />);
    expect(screen.queryAllByTestId("gtag-script")).toHaveLength(0);
  });

  it("does not load gtag when declined", () => {
    document.cookie = "ci_consent=declined; Path=/";
    render(<Analytics />);
    expect(screen.queryAllByTestId("gtag-script")).toHaveLength(0);
  });

  it("loads gtag when previously accepted", () => {
    document.cookie = "ci_consent=accepted; Path=/";
    render(<Analytics />);
    expect(screen.getAllByTestId("gtag-script").length).toBeGreaterThan(0);
  });

  it("loads gtag after clicking Accept in the banner, and stores the cookie", () => {
    render(
      <>
        <ConsentBanner />
        <Analytics />
      </>,
    );
    expect(screen.queryAllByTestId("gtag-script")).toHaveLength(0);
    fireEvent.click(screen.getByText("Accept"));
    expect(readConsent()).toBe("accepted");
    expect(screen.getAllByTestId("gtag-script").length).toBeGreaterThan(0);
    expect(screen.queryByText("Decline")).toBeNull();
  });

  it("Decline stores declined and keeps gtag off", () => {
    render(
      <>
        <ConsentBanner />
        <Analytics />
      </>,
    );
    fireEvent.click(screen.getByText("Decline"));
    expect(readConsent()).toBe("declined");
    expect(screen.queryAllByTestId("gtag-script")).toHaveLength(0);
  });

  it("banner stays hidden once chosen, and re-opens on ci:open-consent", () => {
    document.cookie = "ci_consent=declined; Path=/";
    render(<ConsentBanner />);
    expect(screen.queryByText("Accept")).toBeNull();
    act(() => {
      window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
    });
    expect(screen.getByText("Accept")).toBeTruthy();
  });

  it("switching accepted -> declined removes gtag", () => {
    document.cookie = "ci_consent=accepted; Path=/";
    render(
      <>
        <ConsentBanner />
        <Analytics />
      </>,
    );
    act(() => {
      window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
    });
    fireEvent.click(screen.getByText("Decline"));
    expect(screen.queryAllByTestId("gtag-script")).toHaveLength(0);
  });
});
