import type { Metadata } from "next";
import Link from "next/link";
import { setRequestLocale } from "next-intl/server";
import RelatedTools from "@/components/seo/RelatedTools";

const URL = "https://chessmaster.cyou/chess-opponent-scout";

export const metadata: Metadata = {
  title: "Free Chess Opponent Scout for Chess.com & Lichess",
  description:
    "ChessInt's free chess opponent scout looks up any Chess.com or Lichess username and shows the openings they usually play as White and Black, how you have scored against them, and a short plan to prepare.",
  alternates: { canonical: "/chess-opponent-scout" },
  keywords: [
    "chess opponent scout",
    "scout chess opponent",
    "opponent preparation chess",
    "chess opponent analysis",
    "what does my opponent play chess",
    "chess.com opponent openings",
  ],
  openGraph: {
    title: "Free Chess Opponent Scout — know what they will play",
    description:
      "Enter a Chess.com or Lichess username to see their usual openings, how you score against them, and a plan to prepare — free.",
    url: URL,
    type: "article",
  },
};

const FAQ = [
  {
    q: "How does the opponent scout work?",
    a: "Enter your opponent's username and pick Chess.com or Lichess. ChessInt fetches their recent games from that site and shows what they usually play, with their most common openings as White and as Black.",
  },
  {
    q: "Can I scout any player?",
    a: "You can scout any Chess.com or Lichess username that has public games. If the username cannot be found, or has no recent games, the scout tells you so.",
  },
  {
    q: "How many of their games does it use?",
    a: "Their most recent games on that platform. The page states how many games the picture is based on, and warns when there are only a few, so you know how much to trust it.",
  },
  {
    q: "Does it tell me how I do against their openings?",
    a: "Yes. For each of their usual openings it shows your own record against that opening from your synced games, and a short plan says what to expect or what to prepare for, depending on how you score against it.",
  },
  {
    q: "Is the opponent scout free?",
    a: "Yes. ChessInt is free to use, and the scout is part of it. You need a free account.",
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
  ["What they usually open with", "A one-line answer: their usual first move and the opening they play most."],
  ["Their top openings by colour", "Up to three openings when they play White and three when they play Black, each on a board from your side, with how many of their games it appears in."],
  ["Your record against it", "Your wins, draws and losses against each opening, taken from your own games."],
  ["Your plan", "For each colour, whether to expect an opening or prepare for it, based on how you score against it."],
  ["The numbers", "Their latest rating, their win rate as White and as Black, and their full list of openings with results."],
];

export default async function ChessOpponentScoutPage({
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
        Chess opponent scout
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        Scout your chess opponent before you play
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">
        Type in a <strong className="text-white">Chess.com</strong> or{" "}
        <strong className="text-white">Lichess</strong> username and{" "}
        <strong className="text-white">ChessInt</strong> shows what that opponent
        usually plays, how you have scored against those openings, and a short
        plan to get ready. It is free and uses only public games.
      </p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          Scout an opponent free
        </Link>
      </div>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        What you learn about your opponent
      </h2>
      <ul className="mt-5 space-y-3">
        {SHOWS.map(([name, desc]) => (
          <li key={name} className="surface-card p-4">
            <span className="font-display font-semibold text-white">{name}</span>
            <span className="text-gray-400"> — {desc}</span>
          </li>
        ))}
      </ul>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        Only as good as the games it can see
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        The scout works from an opponent&apos;s recent public games. It tells
        you how many games it used and marks the result as a rough guide when
        there are only a few.
      </p>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        How to scout an opponent
      </h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-gray-400 marker:text-accent-400">
        <li>Create a free ChessInt account and sync your own games.</li>
        <li>Open the Opponent scout, enter their username and choose Chess.com or Lichess.</li>
        <li>Read what they usually play and your plan for each colour.</li>
      </ol>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        Opponent scout — frequently asked questions
      </h2>
      <div className="mt-4 space-y-4">
        {FAQ.map((f) => (
          <div key={f.q} className="surface-card p-5">
            <h3 className="font-display font-semibold text-white">{f.q}</h3>
            <p className="mt-2 leading-relaxed text-gray-400">{f.a}</p>
          </div>
        ))}
      </div>

      <RelatedTools exclude="/chess-opponent-scout" />

      <div className="mt-14 border-t border-ink-600 pt-10 text-center">
        <h2 className="font-display text-2xl font-semibold text-white">
          Walk into the game prepared.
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
