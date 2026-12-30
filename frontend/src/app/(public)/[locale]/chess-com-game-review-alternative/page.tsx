import type { Metadata } from "next";
import Link from "next/link";
import { Link as LocaleLink } from "@/i18n/navigation";
import { setRequestLocale } from "next-intl/server";
import RelatedTools from "@/components/seo/RelatedTools";

const URL = "https://chessmaster.cyou/chess-com-game-review-alternative";
const DASH = "—";

// English-only page: like the other en-only public pages (chess-opponent-scout,
// chess-weakness-analyzer) the copy lives here, canonical stays on the English
// URL and /hi, /gu serve the same body with no hreflang alternates.
export const metadata: Metadata = {
  title: "A Free Alternative to Chess.com Game Review (Chess.com & Lichess)",
  description:
    "Looking for a free alternative to Chess.com Game Review? ChessInt reviews every game move by move at no cost and finds the mistakes you repeat across your whole Chess.com and Lichess history. Compared honestly with Chess.com, Lichess and Chessigma.",
  alternates: { canonical: "/chess-com-game-review-alternative" },
  keywords: [
    "chess.com game review alternative",
    "free chess.com game review",
    "chess game review without premium",
    "free chess game analysis",
    "lichess vs chess.com game review",
    "chess analysis free alternative",
  ],
  openGraph: {
    title: "A free alternative to Chess.com Game Review",
    description:
      "Free move-by-move review for Chess.com and Lichess games, plus the patterns that repeat across your whole history. Honest comparison table inside.",
    url: URL,
    type: "article",
  },
};

const COLUMNS = ["ChessInt", "Chess.com Game Review", "Lichess analysis", "Chessigma"];

// Competitor cells come only from facts checked on their own sites in
// December 2026. DASH means "not listed on their site as of December 2026".
const ROWS: [string, string, string, string, string][] = [
  ["Free move-by-move review", "Yes", "Yes, 1 per day on the free plan", "Yes", "Yes"],
  [
    "Daily review limit on free plan",
    "None",
    "1 per day; unlimited on paid membership",
    "None (all features free)",
    "No daily game limit",
  ],
  ["Imports Chess.com games", "Yes, by username", "Games played on Chess.com", "By PGN upload only", "Yes, by username"],
  ["Imports Lichess games", "Yes, by username", DASH, "Games played on Lichess", "Yes, by username"],
  [
    "Finds repeated weaknesses across all your games",
    "Yes, by game phase and tactic",
    "See their plans",
    "Has a Chess insights feature; see their site",
    DASH,
  ],
  ["Opening win-rates from your games", "Yes", DASH, DASH, DASH],
  [
    "AI coach write-up",
    "Yes, 5 reports per rolling 30 days, unlimited with your own API key",
    DASH,
    DASH,
    "Optional paid Supercoach plan",
  ],
  [
    "Where the engine runs",
    "In your browser (Stockfish)",
    DASH,
    "Lichess servers, plus the browser board",
    "In your browser (WebAssembly)",
  ],
  ["Open source", "Yes (MIT)", "No", "Yes (AGPL-3.0)", DASH],
];

const WHEN = [
  [
    "Use Lichess analysis",
    "if you play on Lichess and want one game taken apart in depth. It is excellent, fully free, and open source.",
  ],
  [
    "Use Chess.com Game Review",
    "if you already have a paid Chess.com membership, or you only need one review a day. It sits right next to the games you just played.",
  ],
  [
    "Use ChessInt",
    "when you want patterns across all your games from both sites: the phase you lose in, the tactics you keep missing, and how you really score with each opening.",
  ],
];

const FAQ = [
  {
    q: "Is there a free alternative to Chess.com Game Review?",
    a: "Yes. ChessInt reviews your games move by move for free, from Brilliant to Blunder, and has no daily review limit. Lichess analysis and Chessigma are also free options. Which fits best depends on whether you want one game explained or patterns across all your games.",
  },
  {
    q: "Can I review Chess.com games without premium?",
    a: "Yes. Enter your Chess.com username in ChessInt, sync your games, and review them for free. Chess.com's own free plan includes one Game Review per day, and unlimited reviews come with a paid membership.",
  },
  {
    q: "Does ChessInt work with Lichess?",
    a: "Yes. ChessInt syncs both Chess.com and Lichess games by username, so one account can show your results across both sites.",
  },
  {
    q: "Is ChessInt really free?",
    a: "Game review and whole-history analysis are free. The AI coach write-up is free for 5 reports per rolling 30 days, or unlimited with your own Anthropic API key, billed to that key. The photo-to-position analyzer needs your own API key or a premium plan. The source code is open under the MIT license.",
  },
  {
    q: "How is this different from one-game review?",
    a: "A one-game review explains one game. ChessInt also looks across your whole history to find what repeats: your weakest game phase, the tactics you miss most, and your opening results, so you know what to practice next.",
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

const H2 = "font-display mt-14 text-2xl font-semibold text-white";
const LINK = "text-accent-300 underline underline-offset-4 hover:text-accent-200";

export default async function ChessComGameReviewAlternativePage({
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
        Chess.com Game Review alternative
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        A free alternative to Chess.com Game Review
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">
        Chess.com Game Review walks through a game move by move and labels each move,
        and on the free plan you get one review a day. <strong className="text-white">ChessInt</strong>{" "}
        reviews every game for free, and then goes a step further: it looks across your{" "}
        <strong className="text-white">whole history</strong> on Chess.com and Lichess to show
        the mistakes you keep repeating.
      </p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          Review my games free
        </Link>
      </div>

      <h2 className={H2}>How they compare</h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        Lichess and Chessigma are good free tools too, so they are in the table. A dash ({DASH})
        means the feature is not listed on their site as of December 2026.
      </p>
      <div className="mt-5 overflow-x-auto rounded-lg border border-ink-600">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-ink-600 bg-ink-800">
              <th scope="col" className="p-3 font-display font-semibold text-white">
                Feature
              </th>
              {COLUMNS.map((c) => (
                <th key={c} scope="col" className="p-3 font-display font-semibold text-white">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([feature, ...cells]) => (
              <tr key={feature} className="border-b border-ink-600 align-top last:border-b-0">
                <th scope="row" className="p-3 font-medium text-gray-200">
                  {feature}
                </th>
                {cells.map((cell, i) => (
                  <td key={i} className="p-3 text-gray-400">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-gray-500">
        Competitor details checked December 2026; features change, so check their sites.{" "}
        {DASH} means not listed on their site as of December 2026.
      </p>

      <h2 className={H2}>What ChessInt gives you</h2>
      <ul className="mt-4 space-y-3 leading-relaxed text-gray-400">
        <li>
          <strong className="text-white">Free move-by-move review</strong> with each move
          labelled from Brilliant to Blunder, and no daily review limit. See{" "}
          <LocaleLink href="/game-review" className={LINK}>
            free game review
          </LocaleLink>
          .
        </li>
        <li>
          <strong className="text-white">Patterns across all your games:</strong> your weakest
          phase, the tactics you miss, and your results with each opening.
        </li>
        <li>
          <strong className="text-white">Both sites by username.</strong> Chess.com and Lichess
          games sync together.
        </li>
        <li>
          <strong className="text-white">Engine in your browser.</strong> Stockfish runs on
          your device, and the project is open source.
        </li>
        <li>
          <strong className="text-white">An AI coach write-up</strong> with targeted drills, for
          up to 5 reports per rolling 30 days, or unlimited with your own API key.
        </li>
      </ul>
      <p className="mt-4 leading-relaxed text-gray-400">
        Want a taste first? Try{" "}
        <LocaleLink href="/wrapped" className={LINK}>
          ChessInt Wrapped
        </LocaleLink>
        , a year-in-chess summary from just a username.
      </p>

      <h2 className={H2}>When to use which</h2>
      <ul className="mt-4 space-y-3">
        {WHEN.map(([name, desc]) => (
          <li key={name} className="surface-card p-4">
            <span className="font-display font-semibold text-white">{name}</span>
            <span className="text-gray-400"> {desc}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 leading-relaxed text-gray-400">
        They also work together: review a single game wherever you like, and use ChessInt to
        decide what to practice.
      </p>

      <h2 className={H2}>Frequently asked questions</h2>
      <div className="mt-4 space-y-4">
        {FAQ.map((f) => (
          <div key={f.q} className="surface-card p-5">
            <h3 className="font-display font-semibold text-white">{f.q}</h3>
            <p className="mt-2 leading-relaxed text-gray-400">{f.a}</p>
          </div>
        ))}
      </div>

      <RelatedTools exclude="/chess-com-game-review-alternative" />

      <div className="mt-14 border-t border-ink-600 pt-10 text-center">
        <h2 className="font-display text-2xl font-semibold text-white">
          Find what your games keep telling you.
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
