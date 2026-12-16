import { ImageResponse } from "next/og";
import { API_BASE } from "@/lib/api";
import { isValidUsername, ogText } from "@/lib/wrapped/og";
import type { WrappedRecord } from "@/lib/wrapped/types";

export const alt = "ChessInt Wrapped 2026";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function load(platform: string, username: string): Promise<WrappedRecord | null> {
  try {
    if (platform !== "chesscom" && platform !== "lichess") return null;
    if (!isValidUsername(username)) return null;
    const res = await fetch(
      `${API_BASE}/public/wrapped/${platform}/${encodeURIComponent(username.toLowerCase())}`,
      { signal: AbortSignal.timeout(3000), cache: "no-store" },
    );
    if (res.status !== 200) return null;
    return (await res.json()) as WrappedRecord;
  } catch {
    return null;
  }
}

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ platform: string; username: string }>;
}) {
  const { platform, username } = await params;
  const record = await load(platform, username);
  const { headline, sub } = ogText(record, username);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column",
          justifyContent: "center", alignItems: "flex-start", background: "#080d14",
          padding: "90px", fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 26, letterSpacing: 6, color: "#dfa868", fontWeight: 600 }}>
          ChessInt Wrapped 2026
        </div>
        <div style={{ display: "flex", fontSize: 70, fontWeight: 800, color: "#f2efe9", marginTop: 40, lineHeight: 1.1 }}>
          {headline}
        </div>
        <div style={{ display: "flex", fontSize: 44, color: "#dfa868", marginTop: 28, fontWeight: 600 }}>
          {sub}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#8a93a0", marginTop: 64 }}>
          chessmaster.cyou
        </div>
      </div>
    ),
    { ...size },
  );
}
