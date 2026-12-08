"use client";

import type { ReactNode } from "react";
import { instagramHref, trackInstagramClick, type InstagramPlacement } from "@/lib/instagram";

export default function InstagramLink({
  placement,
  className,
  children,
}: {
  placement: InstagramPlacement;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={instagramHref(placement)}
      target="_blank"
      rel="noopener"
      className={className}
      onClick={() => trackInstagramClick(placement)}
    >
      {children}
    </a>
  );
}
