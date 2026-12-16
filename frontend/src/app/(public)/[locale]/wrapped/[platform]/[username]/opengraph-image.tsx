import { ImageResponse } from "next/og";
import { loadOgRecord, ogText } from "@/lib/wrapped/og";

export const alt = "ChessInt Wrapped 2026";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const runtime = "nodejs";

function decode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ platform: string; username: string }>;
}) {
  const { platform, username: rawUsername } = await params;
  const username = decode(rawUsername);
  const record = await loadOgRecord(platform, username);
  const { headline, sub } = ogText(record, username);
  try {
    return renderCard(headline, sub);
  } catch {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#080d14", color: "#f2efe9", fontSize: 64 }}>
          ChessInt Wrapped 2026
        </div>
      ),
      { ...size },
    );
  }
}

function renderCard(headline: string, sub: string) {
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
