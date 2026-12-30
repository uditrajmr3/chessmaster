import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ContactEmail from "@/components/legal/ContactEmail";
import { A, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Data Sharing",
  description:
    "Which third-party services receive data from ChessInt, what they receive and why. We do not sell your data.",
  alternates: { canonical: "/data-sharing" },
};

const ROWS: { who: string; gets: string; why: string; policy: string }[] = [
  {
    who: "Anthropic (Claude)",
    gets: "AI coach: aggregated stats and example positions from your games. Position analyzer: the image you upload.",
    why: "To write your coaching report and read a board from a photo.",
    policy: "https://www.anthropic.com/legal/privacy",
  },
  {
    who: "Razorpay",
    gets: "Order details and your account id in the order notes. You enter payment details on Razorpay, not on ChessInt.",
    why: "To take the one-time Premium payment.",
    policy: "https://razorpay.com/privacy/",
  },
  {
    who: "Google Analytics 4",
    gets: "Page views and usage events, only after you accept analytics cookies.",
    why: "To understand how the site is used.",
    policy: "https://policies.google.com/privacy",
  },
  {
    who: "Resend",
    gets: "Your email address and the message content.",
    why: "To send verification and password-reset emails.",
    policy: "https://resend.com/legal/privacy-policy",
  },
  {
    who: "Telegram",
    gets: "Owner-only alerts: new sign-up email, linked usernames and sign-up source; purchase email and amount; feedback you send, with your email only if you allow a reply; error traces with a user id.",
    why: "So the owner can run and fix the service. Not visible to other users.",
    policy: "https://telegram.org/privacy",
  },
  {
    who: "Lichess and Chess.com",
    gets: "Your public username, to fetch your public games from their public APIs.",
    why: "To import the games you ask us to analyze.",
    policy: "https://lichess.org/privacy",
  },
  {
    who: "Oracle Cloud",
    gets: "Hosts the servers and database that hold your data.",
    why: "Hosting (cloud server).",
    policy: "https://www.oracle.com/legal/privacy/",
  },
  {
    who: "Cloudflare",
    gets: "Web traffic to chessmaster.cyou passes through it.",
    why: "DNS and proxying.",
    policy: "https://www.cloudflare.com/privacypolicy/",
  },
];

export default async function DataSharingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <LegalPage
      title="Data Sharing"
      intro={
        <>
          <strong className="text-white">We do not sell your data.</strong> We share it only with the services below, only
          for the reason listed. Stockfish (the chess engine) runs in your browser, so analysis does not leave your
          device. More detail is in the <A href="/privacy">Privacy Policy</A>.
        </>
      }
    >
      <Section title="Who receives what">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-white">
                <th className="py-2 pr-4 font-semibold">Service</th>
                <th className="py-2 pr-4 font-semibold">What they receive</th>
                <th className="py-2 pr-4 font-semibold">Why</th>
                <th className="py-2 font-semibold">Their policy</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.who} className="border-b border-white/5 align-top">
                  <td className="py-3 pr-4 font-medium text-white">{r.who}</td>
                  <td className="py-3 pr-4">{r.gets}</td>
                  <td className="py-3 pr-4">{r.why}</td>
                  <td className="py-3">
                    <A href={r.policy}>Policy</A>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Social media and public content">
        <p>
          ChessInt runs an Instagram account, <A href="https://www.instagram.com/vaani.checkmate">@vaani.checkmate</A>.
          We only publish chess positions from games of users who gave us explicit consent, and we show them without
          names, links or dates. Any future leaderboard will be opt-in. To have something removed, email us and we will
          take it down within 48 hours: <ContactEmail subject="ChessInt content removal" />.
        </p>
      </Section>

      <Section title="Legal requests">
        <p>
          We may disclose data if the law requires it, for example under a valid order from an Indian authority.
        </p>
      </Section>
    </LegalPage>
  );
}
