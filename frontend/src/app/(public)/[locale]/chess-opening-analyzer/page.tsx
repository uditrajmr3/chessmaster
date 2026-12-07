import type { Metadata } from "next";
import Link from "next/link";
import { setRequestLocale } from "next-intl/server";
import RelatedTools from "@/components/seo/RelatedTools";

const URL = "https://chessmaster.cyou/chess-opening-analyzer";

export const metadata: Metadata = {
  title: "Free Chess Opening Analyzer for Chess.com & Lichess",
  description:
    "ChessInt's free chess opening analyzer builds your opening repertoire report from your own Chess.com and Lichess games: wins, draws and losses for every opening, which ones to keep, and where your first mistake happens.",
  alternates: { canonical: "/chess-opening-analyzer" },
  keywords: [
    "chess opening analyzer",
    "opening repertoire analysis",
    "best openings for me",
    "chess opening statistics",
    "chess.com opening stats",
    "lichess opening stats",
  ],
  openGraph: {
    title: "Free Chess Opening Analyzer — which openings work for you",
    description:
      "Win/draw/loss for every opening you play, as White and as Black, and where your first mistake happens — from your own games.",
    url: URL,
    type: "article",
  },
};

const FAQ = [
  {
    q: "What does the opening analyzer show?",
    a: "For each opening you play, as White and as Black separately, it shows how many times you played it, your wins, draws and losses, your score, the opening code, and the average points you lose per move. It headlines the opening you score best with and, when the results back it up, the one you struggle with.",
  },
  {
    q: "How does it tell me which openings to keep?",
    a: "Each opening gets a label: Keep playing, Needs work, or Too few games. The labels come from your own results, so an opening with only a handful of games is marked as too few to judge rather than guessed at.",
  },
  {
    q: "Can it show where I go wrong in an opening?",
    a: "Yes. Where it has found your first mistake in an opening, you can open it on a board to see the move you played and the better one.",
  },
  {
    q: "Is the opening analyzer free, and does it work with Lichess?",
    a: "It is free, and it works with both Chess.com and Lichess. ChessInt only needs your public username to import your games.",
  },
  {
    q: "Does it tell me what to play instead?",
    a: "It reports how your own openings perform and where your first mistakes happen; it does not build a repertoire for you. It links to opening puzzles so you can practise the phase.",
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const SHOWS = [
  ["Games, wins, draws, losses", "How often you played each opening and how it went, as a win/draw/loss bar."],
  ["Your best and worst", "A one-line answer to “Which openings work for me?” naming where you score best and, when the results support it, where you struggle."],
  ["Keep or rework", "A Keep playing, Needs work or Too few games label on each opening."],
  ["The position on a board", "The opening shown on a board after its first moves, from your side."],
  ["Where you go wrong", "Your first mistake in the opening, with the move you played and the better one."],
  ["Score and accuracy", "Your score (a win counts 1, a draw half), the opening code and your average points lost per move."],
];

export default async function ChessOpeningAnalyzerPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <p className="font-mono text-xs uppercase tracking-[0.25em] text-accent-400">
        Chess opening analyzer
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        See which chess openings actually work for you
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">
        <strong className="text-white">ChessInt</strong> turns your{" "}
        <strong className="text-white">Chess.com</strong> and{" "}
        <strong className="text-white">Lichess</strong> games into an opening
        repertoire report: every opening you play, how you score with it as
        White and as Black, and where your first mistake tends to happen. It is
        free and built from your own games, not from generic theory.
      </p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          Analyze my openings free
        </Link>
      </div>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        Your opening repertoire, from your own results
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        Switch between your games as White and as Black, and each opening gets
        its own card:
      </p>
      <ul className="mt-5 space-y-3">
        {SHOWS.map(([name, desc]) => (
          <li key={name} className="surface-card p-4">
            <span className="font-display font-semibold text-white">{name}</span>
            <span className="text-gray-400"> — {desc}</span>
          </li>
        ))}
      </ul>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        How to analyze your openings
      </h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-gray-400 marker:text-accent-400">
        <li>Create a free ChessInt account.</li>
        <li>Add your Chess.com or Lichess username in Settings.</li>
        <li>Sync your games, then open Openings to see your repertoire.</li>
      </ol>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        Opening analyzer — frequently asked questions
      </h2>
      <div className="mt-4 space-y-4">
        {FAQ.map((f) => (
          <div key={f.q} className="surface-card p-5">
            <h3 className="font-display font-semibold text-white">{f.q}</h3>
            <p className="mt-2 leading-relaxed text-gray-400">{f.a}</p>
          </div>
        ))}
      </div>

      <RelatedTools exclude="/chess-opening-analyzer" />

      <div className="mt-14 border-t border-ink-600 pt-10 text-center">
        <h2 className="font-display text-2xl font-semibold text-white">
          Find the openings worth keeping.
        </h2>
        <Link
          href="/register"
          className="mt-6 inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          Get started free
        </Link>
      </div>
    </main>
  );
}
