import type { Metadata } from "next";
import Link from "next/link";
import { Link as LocaleLink } from "@/i18n/navigation";
import { setRequestLocale } from "next-intl/server";
import RelatedTools from "@/components/seo/RelatedTools";

const URL = "https://chessmaster.cyou/chess-weakness-analyzer";

export const metadata: Metadata = {
  title: "Free Chess Weakness Analyzer for Chess.com & Lichess",
  description:
    "ChessInt's free chess weakness analyzer reads your Chess.com and Lichess games and shows the mistakes you keep repeating: your weakest game phase, the tactics you miss, clock trouble, and your costliest moves.",
  alternates: { canonical: "/chess-weakness-analyzer" },
  keywords: [
    "chess weakness analyzer",
    "find my chess weaknesses",
    "chess mistakes analysis",
    "chess.com weaknesses",
    "lichess weaknesses",
    "recurring chess mistakes",
  ],
  openGraph: {
    title: "Free Chess Weakness Analyzer — find what you keep getting wrong",
    description:
      "Your weakest phase, the tactics you miss, your clock habits and your costliest mistakes — from your own Chess.com and Lichess games.",
    url: URL,
    type: "article",
  },
};

const FAQ = [
  {
    q: "What does the chess weakness analyzer show?",
    a: "It answers one question: what do you keep getting wrong? You get a plain-language headline (for example your weakest game phase or the tactic you miss most), your most costly mistakes shown on a board with the better move, the tactics you miss, grades for the opening, middlegame and endgame, and a check of your clock, colour and endgame results.",
  },
  {
    q: "Is the weakness analyzer free?",
    a: "Yes. ChessInt is free to use, and the weakness analysis is part of it.",
  },
  {
    q: "Does it work with Lichess as well as Chess.com?",
    a: "Yes. Add a Chess.com username, a Lichess username, or both. ChessInt only needs your public username to import your games.",
  },
  {
    q: "How many games does it need?",
    a: "The patterns appear once ten of your games have been analyzed. Until then the page tells you how many more it needs. The more analyzed games you have, the more reliable the patterns are.",
  },
  {
    q: "Can I practise the weaknesses it finds?",
    a: "Yes. Where it finds a weak phase or a tactic you miss, the page links to puzzles for that phase or tactic.",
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

const FINDINGS = [
  ["Your costliest mistakes", "The moves that cost you the most, each on a board with the move you played and the better one."],
  ["Tactics you miss most", "A count for each tactical motif you overlook, with an example position and a link to practise it."],
  ["Where in the game it goes wrong", "Opening, middlegame and endgame graded separately, with your weakest phase marked."],
  ["Clock trouble", "How often you blunder when your clock is low compared with when you have plenty of time."],
  ["White versus Black", "Your win rate with each colour, and whether one side is clearly weaker."],
  ["Endgame conversion", "How often you win an endgame you reached clearly ahead."],
];

export default async function ChessWeaknessAnalyzerPage({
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
        Chess weakness analyzer
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        Find the chess weaknesses holding your rating back
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">
        <strong className="text-white">ChessInt</strong> looks across your{" "}
        <strong className="text-white">Chess.com</strong> and{" "}
        <strong className="text-white">Lichess</strong> games and tells you what
        you keep getting wrong: the phase of the game where you lose the most
        ground, the tactics you miss again and again, how you play on a low
        clock, and the single moves that cost you the most. It is free and only
        needs your public username.
      </p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          Find my weaknesses free
        </Link>
      </div>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        One question, answered from your own games
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        The page opens with a plain-language answer to &ldquo;What do I keep
        getting wrong?&rdquo; — for example your weakest game phase, the tactic
        you miss most, or that you blunder far more often when you are low on
        clock. Underneath, the evidence:
      </p>
      <ul className="mt-5 space-y-3">
        {FINDINGS.map(([name, desc]) => (
          <li key={name} className="surface-card p-4">
            <span className="font-display font-semibold text-white">{name}</span>
            <span className="text-gray-400"> — {desc}</span>
          </li>
        ))}
      </ul>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        From finding a weakness to fixing it
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        Each finding comes with a next step. A weak phase or a tactic you miss
        links to puzzles for exactly that, a clock problem links to a look at how
        you use your time, and a colour gap links to your openings. For a
        move-by-move look at one game, use the{" "}
        <LocaleLink
          href="/game-review"
          className="text-accent-300 underline underline-offset-4 hover:text-accent-200"
        >
          free game review
        </LocaleLink>
        .
      </p>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        How to analyze your chess weaknesses
      </h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-gray-400 marker:text-accent-400">
        <li>Create a free ChessInt account.</li>
        <li>Add your Chess.com or Lichess username in Settings.</li>
        <li>Sync and analyze your games, then open My mistakes to see your patterns.</li>
      </ol>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        Weakness analyzer — frequently asked questions
      </h2>
      <div className="mt-4 space-y-4">
        {FAQ.map((f) => (
          <div key={f.q} className="surface-card p-5">
            <h3 className="font-display font-semibold text-white">{f.q}</h3>
            <p className="mt-2 leading-relaxed text-gray-400">{f.a}</p>
          </div>
        ))}
      </div>

      <RelatedTools exclude="/chess-weakness-analyzer" />

      <div className="mt-14 border-t border-ink-600 pt-10 text-center">
        <h2 className="font-display text-2xl font-semibold text-white">
          Stop repeating the same mistakes.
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
