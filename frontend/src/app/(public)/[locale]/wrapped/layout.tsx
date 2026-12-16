import { Noto_Sans_Devanagari, Noto_Sans_Gujarati } from "next/font/google";

// Indic fonts are scoped to the Wrapped routes so the rest of the site stays light. The glyph
// subsets are unicode-range split, so English visitors never download them (preload is off).
// They also serve the share cards: html-to-image inlines every @font-face on the page into the PNG.
const notoDeva = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "700"],
  variable: "--font-noto-deva",
  display: "swap",
  preload: false,
});

const notoGuj = Noto_Sans_Gujarati({
  subsets: ["gujarati"],
  weight: ["400", "700"],
  variable: "--font-noto-guj",
  display: "swap",
  preload: false,
});

export default function WrappedLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`mx-auto w-full ${notoDeva.variable} ${notoGuj.variable}`}
      style={{
        fontFamily:
          "var(--font-body), var(--font-noto-deva), var(--font-noto-guj), system-ui, -apple-system, sans-serif",
      }}
    >
      {children}
    </div>
  );
}
