import type { Metadata } from "next";
import Link from "next/link";
import { setRequestLocale } from "next-intl/server";
import RelatedTools from "@/components/seo/RelatedTools";

const URL = "https://chessmaster.cyou/chess-rating-predictor";

export const metadata: Metadata = {
  title: "Free Chess Rating Predictor for Chess.com & Lichess",
  description:
    "ChessInt's free chess rating predictor projects where your Chess.com or Lichess rating is heading from your recent games, with a likely range, a milestone estimate, and which phase of your game is improving or stuck.",
  alternates: { canonical: "/chess-rating-predictor" },
  keywords: [
    "chess rating predictor",
    "chess elo predictor",
    "future chess rating",
    "chess rating forecast",
    "predict my chess rating",
    "am I improving at chess",
  ],
  openGraph: {
    title: "Free Chess Rating Predictor — where is your rating heading?",
    description:
      "A projection of your rating from your recent games, with a likely range and what is helping or holding it back — free, for Chess.com and Lichess.",
    url: URL,
    type: "article",
  },
};

const FAQ = [
  {
    q: "How does the chess rating predictor work?",
    a: "It looks at your recent games in one rating pool (a platform and time control, such as Chess.com rapid), works out the pace your rating is moving at, and projects that pace forward. The chart shows your rating so far as a solid line, the projection as a dashed line, and a shaded area for the range it could fall in.",
  },
  {
    q: "Is the prediction accurate?",
    a: "Treat it as a rough guide. It extends your recent pace and shows a range rather than a single promise, and it states how many games and months it is based on. It does not know about future study, breaks or a change in how you play.",
  },
  {
    q: "Will it tell me when I will reach my next rating milestone?",
    a: "When your rating is rising, it gives an estimated month for your next milestone, sometimes as a range. If the pace is flat, falling, or too slow to reach a milestone within a year, it says so instead of inventing a date.",
  },
  {
    q: "What if I have not played much recently?",
    a: "Without enough recent games in a pool, or if you have not played it for a while, the predictor says it cannot tell where your rating is heading rather than guessing.",
  },
  {
    q: "Is it free, and does it work with Lichess?",
    a: "It is free and works with both Chess.com and Lichess. ChessInt only needs your public username to import your games.",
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
  ["A plain-language answer", "Am I improving, and when will I reach my next milestone? — answered in a sentence for the rating pool you are viewing."],
  ["Rating chart with a projection", "Your rating history, a dashed projection, and a shaded range showing where it could land."],
  ["Milestone estimate", "The month you could reach your next milestone at your current pace, with an earliest-to-latest range when there is one."],
  ["What is improving, what is stuck", "Opening, middlegame and endgame each marked Improving, Steady or Slipping, based on how many costly mistakes you make compared with before."],
  ["The numbers behind it", "Your rating change per month, highest and lowest weekly average, recent win rate, and a month-by-month table."],
];

export default async function ChessRatingPredictorPage({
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
        Chess rating predictor
      </p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white sm:text-5xl">
        Where is your chess rating heading?
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-gray-400">
        <strong className="text-white">ChessInt</strong> projects your{" "}
        <strong className="text-white">Chess.com</strong> or{" "}
        <strong className="text-white">Lichess</strong> rating forward from your
        recent games, shows the range it could land in, estimates when you could
        reach your next milestone, and points to the phase of your game that is
        helping or holding you back. It is free, and it is a rough guide rather
        than a promise.
      </p>

      <div className="mt-8">
        <Link
          href="/register"
          className="inline-block rounded-lg bg-accent-500 px-6 py-3 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 btn-press"
        >
          Predict my rating free
        </Link>
      </div>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        What the rating predictor shows
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        Each forecast covers one kind of game, such as Chess.com rapid, and you
        can filter to switch between them.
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
        Honest about what it cannot know
      </h2>
      <p className="mt-3 leading-relaxed text-gray-400">
        The predictor extends the pace of your recent games. It states how many
        games and months a forecast is based on, and it holds the forecast back
        when there are too few recent games, instead of showing a made-up number.
      </p>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        How to predict your chess rating
      </h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-gray-400 marker:text-accent-400">
        <li>Create a free ChessInt account.</li>
        <li>Add your Chess.com or Lichess username in Settings.</li>
        <li>Sync your games, then open the Rating predictor.</li>
      </ol>

      <h2 className="font-display mt-14 text-2xl font-semibold text-white">
        Rating predictor — frequently asked questions
      </h2>
      <div className="mt-4 space-y-4">
        {FAQ.map((f) => (
          <div key={f.q} className="surface-card p-5">
            <h3 className="font-display font-semibold text-white">{f.q}</h3>
            <p className="mt-2 leading-relaxed text-gray-400">{f.a}</p>
          </div>
        ))}
      </div>

      <RelatedTools exclude="/chess-rating-predictor" />

      <div className="mt-14 border-t border-ink-600 pt-10 text-center">
        <h2 className="font-display text-2xl font-semibold text-white">
          See where your rating could go next.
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
