"use client";

import { useSyncExternalStore } from "react";

// The address is assembled in the browser so it never appears in server HTML
// (basic scraper protection). Server snapshot is empty.
const PARTS = ["uditraj3426", "gmail.com"];
const noop = () => () => {};

export default function ContactEmail({ subject }: { subject?: string }) {
  const address = useSyncExternalStore(
    noop,
    () => PARTS.join("@"),
    () => "",
  );
  if (!address) return <span className="text-gray-500">(email loads with JavaScript)</span>;
  const href = `mailto:${address}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
  return (
    <a href={href} className="text-accent-300 underline underline-offset-4 hover:text-accent-200">
      {address}
    </a>
  );
}
