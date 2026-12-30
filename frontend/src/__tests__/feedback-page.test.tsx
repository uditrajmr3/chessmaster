/** Feedback page: validation, submit payload, preselected area, errors keep the text. */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

let search = "";
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
}));
jest.mock("@/lib/api", () => ({ api: { sendFeedback: jest.fn() } }));

import FeedbackPage from "@/app/(app)/feedback/page";
import { api } from "@/lib/api";
import { writeConsent } from "@/lib/consent";
import { areaFromPath } from "@/lib/feedback";

const send = api.sendFeedback as jest.Mock;
const gtag = jest.fn();

const area = () => screen.getByLabelText("Which part of the app? (optional)") as HTMLSelectElement;
const message = () => screen.getByLabelText("Your message") as HTMLTextAreaElement;
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const type = (value: string) => fireEvent.change(message(), { target: { value } });

beforeEach(() => {
  jest.clearAllMocks();
  search = "";
  writeConsent("declined");
  (window as unknown as { gtag: unknown }).gtag = gtag;
  send.mockResolvedValue({ ok: true });
});

it("maps paths to areas", () => {
  expect(areaFromPath("/")).toBe("dashboard");
  expect(areaFromPath("/hi")).toBe("dashboard");
  expect(areaFromPath("/games/abc")).toBe("games");
  expect(areaFromPath("/gu/learn/x")).toBe("learn");
  expect(areaFromPath("/position-analyzer")).toBe("position");
  expect(areaFromPath("/report")).toBe("report");
  expect(areaFromPath("/settings")).toBe("");
  expect(areaFromPath("/gamesx")).toBe("");
  expect(areaFromPath(null)).toBe("");
});

it("preselects the area from ?from=", () => {
  search = "from=%2Fpuzzles";
  render(<FeedbackPage />);
  expect(area().value).toBe("puzzles");
});

it("requires a type and at least 5 characters after trimming", () => {
  render(<FeedbackPage />);
  type("  abcd   ");
  submit();
  expect(screen.getByText("Choose a type.")).toBeInTheDocument();
  expect(screen.getByText("Write between 5 and 2000 characters.")).toBeInTheDocument();
  type("x".repeat(2001));
  pick("Feature request");
  submit();
  expect(screen.getByText("Write between 5 and 2000 characters.")).toBeInTheDocument();
  expect(send).not.toHaveBeenCalled();
});

it("changes the placeholder with the type", () => {
  render(<FeedbackPage />);
  const before = message().placeholder;
  pick("Something is broken");
  expect(message().placeholder).not.toBe(before);
});

it("submits, thanks, tracks without the message, and offers another", async () => {
  writeConsent("accepted");
  search = "from=%2Fgames%2Fabc";
  render(<FeedbackPage />);
  const consent = screen.getByRole("checkbox", { name: "You can email me about this" });
  expect(consent).not.toBeChecked();
  pick("I like something");
  type("  the eval bar  ");
  submit();
  expect(await screen.findByText("Thank you. We got your feedback.")).toBeInTheDocument();
  expect(send).toHaveBeenCalledWith({
    kind: "like", area: "games", message: "the eval bar",
    page: "/games/abc", locale: "en", can_contact: false,
  });
  expect(gtag).toHaveBeenCalledWith("event", "feedback_submit", { kind: "like", area: "games" });
  fireEvent.click(screen.getByRole("button", { name: "Send another" }));
  expect(message().value).toBe("");
});

it("sends consent and no area when none is chosen", async () => {
  render(<FeedbackPage />);
  pick("Improvement");
  type("bigger board please");
  fireEvent.click(screen.getByRole("checkbox"));
  submit();
  await waitFor(() => expect(send).toHaveBeenCalled());
  expect(send.mock.calls[0][0]).toMatchObject({ area: null, page: null, can_contact: true });
});

it.each([
  [500, "Could not send. Your text is still here, so try again."],
  [429, "You have sent a lot of feedback this hour. Please try again later."],
])("keeps the text after a %s error", async (code, copy) => {
  send.mockRejectedValue(Object.assign(new Error("x"), { status: code }));
  render(<FeedbackPage />);
  pick("Something is broken");
  type("sync never ends");
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(copy);
  expect(message().value).toBe("sync never ends");
  expect(gtag).not.toHaveBeenCalled();
});
