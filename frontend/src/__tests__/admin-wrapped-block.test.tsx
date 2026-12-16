import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("@/lib/api", () => ({ api: { adminWrappedBlock: jest.fn() } }));

import WrappedBlockForm from "@/components/admin/WrappedBlockForm";
import { api } from "@/lib/api";

const block = api.adminWrappedBlock as jest.Mock;
beforeEach(() => jest.clearAllMocks());

test("submits {platform, username, reason} and shows success", async () => {
  block.mockResolvedValue({ blocked: true });
  render(<WrappedBlockForm />);
  fireEvent.change(screen.getByLabelText("Platform"), { target: { value: "lichess" } });
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: " Some_User " } });
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "asked" } });
  fireEvent.click(screen.getByRole("button", { name: "Block" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Blocked."));
  expect(block).toHaveBeenCalledWith({ platform: "lichess", username: "Some_User", reason: "asked" });
});

test("shows an error when the call fails", async () => {
  block.mockRejectedValue(new Error("x"));
  render(<WrappedBlockForm />);
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "bad" } });
  fireEvent.click(screen.getByRole("button", { name: "Block" }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
});
