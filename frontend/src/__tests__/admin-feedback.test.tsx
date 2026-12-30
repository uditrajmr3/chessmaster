/** Admin feedback section: counts, filters, IST dates, plain-text messages, status change. */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("@/lib/api", () => ({
  api: { adminFeedback: jest.fn(), adminSetFeedbackStatus: jest.fn() },
}));

import FeedbackSection from "@/components/admin/FeedbackSection";
import { api } from "@/lib/api";

const list = api.adminFeedback as jest.Mock;
const setStatus = api.adminSetFeedbackStatus as jest.Mock;

const item = {
  id: 7, created_at: "2026-12-30T20:00:00Z", kind: "broken", area: "games",
  message: "<img src=x onerror=alert(1)>", page: "/games", locale: "en",
  status: "new", email: "a@b.com", can_contact: true,
};

beforeEach(() => {
  jest.clearAllMocks();
  list.mockResolvedValue({
    items: [item, { ...item, id: 8, message: "quiet one", email: "c@d.com", can_contact: false }],
    total: 2, page: 1, page_size: 50, by_kind: { broken: 2 }, by_area: { games: 2 },
  });
  setStatus.mockResolvedValue({ id: 7, status: "done" });
});

it("renders markup as text, IST date, counts and the consent marker", async () => {
  const { container } = render(<FeedbackSection />);
  expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  expect(container.querySelector("img")).toBeNull();
  // 20:00 UTC on 30 Dec is 01:30 on 31 Dec in India.
  expect(screen.getAllByText(/31 Dec 2026.*01:30/)).toHaveLength(2);
  expect(screen.getByText("broken: 2")).toBeInTheDocument();
  expect(screen.getByText("games: 2")).toBeInTheDocument();
  expect(screen.getAllByText("OK to email")).toHaveLength(1);
});

it("filters by kind and status", async () => {
  render(<FeedbackSection />);
  await screen.findByText("quiet one");
  fireEvent.change(screen.getByLabelText("Filter by kind"), { target: { value: "broken" } });
  fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "new" } });
  await waitFor(() => expect(list).toHaveBeenLastCalledWith({ kind: "broken", status: "new", page: 1 }));
});

it("updates a status", async () => {
  render(<FeedbackSection />);
  await screen.findByText("quiet one");
  fireEvent.change(screen.getByLabelText("Status of feedback 7"), { target: { value: "done" } });
  await waitFor(() => expect(setStatus).toHaveBeenCalledWith(7, "done"));
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
});

it("says when a status change fails", async () => {
  setStatus.mockRejectedValue(new Error("x"));
  render(<FeedbackSection />);
  await screen.findByText("quiet one");
  fireEvent.change(screen.getByLabelText("Status of feedback 7"), { target: { value: "done" } });
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not");
});
