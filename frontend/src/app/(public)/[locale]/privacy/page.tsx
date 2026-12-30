import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ContactEmail from "@/components/legal/ContactEmail";
import { A, Bullets, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What ChessInt collects, how it is used, which cookies it sets, how long data is kept, and how to access, export or delete your data.",
  alternates: { canonical: "/privacy" },
};

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <LegalPage
      title="Privacy Policy"
      intro="ChessInt analyzes your own chess games. This page explains, in plain words, what data we handle and what control you have over it."
    >
      <Section title="Who we are">
        <p>
          ChessInt (https://chessmaster.cyou) is run by Udit Raj, an independent developer in India (
          <A href="https://uditraj.site">uditraj.site</A>). The source code is public at{" "}
          <A href="https://github.com/uditrajmr3/chessmaster">GitHub</A>. For privacy purposes Udit Raj is the data
          fiduciary / controller.
        </p>
      </Section>

      <Section title="What we collect">
        <Bullets
          items={[
            "Account: your email address and a hashed password (we never store your password in readable form).",
            "Linked chess accounts: your Lichess and/or Chess.com username.",
            "Your games: the games we import from Lichess and Chess.com for the usernames you link (public data from those sites), and the move-by-move analysis, reports and puzzle progress we generate from them.",
            "Sign-up source: where you came from when you registered (referrer, campaign tags, landing page).",
            "Your own Anthropic API key, only if you choose to add one. It is stored encrypted.",
            "Payments: if you buy Premium, Razorpay processes the payment. We keep the order and payment record (amount, status, ids). We do not receive or store your card or UPI details.",
            "Usage analytics: only if you accept analytics cookies (see Cookies below).",
          ]}
        />
        <p>
          Images you upload to the position analyzer are processed in memory and sent to Anthropic to read the board.
          We do not store them.
        </p>
      </Section>

      <Section title="How we use it">
        <Bullets
          items={[
            "To run the service: import and analyze your games, show your weaknesses, openings and puzzles.",
            "To generate your AI coaching report and position-analyzer results.",
            "To sign you in, send transactional email (verification, password reset) and process Premium purchases.",
            "To understand how the site is used (analytics, only with your consent) and to keep it working (error alerts to the owner).",
            "We do not sell your data and we do not use it for advertising.",
          ]}
        />
        <p>
          See <A href="/data-sharing">Data sharing</A> for the services that receive data on our behalf.
        </p>
      </Section>

      <Section title="AI processing">
        <p>
          The AI coach sends aggregated statistics from your games, plus a few example positions, to Anthropic to write
          your report. The position analyzer sends the image you upload to Anthropic. If you add your own API key, those
          requests use your key. AI output can be wrong; see the <A href="/terms">Terms</A>.
        </p>
      </Section>

      <Section id="cookies" title="Cookies and local storage">
        <p>We set as few as we can. Analytics cookies load only after you press Accept in the cookie banner.</p>
        <Bullets
          items={[
            <>
              <strong className="text-white">Sign-in cookie</strong>: keeps you logged in. HttpOnly, lasts 7 days.
              Essential.
            </>,
            <>
              <strong className="text-white">locale</strong>: remembers your language. 1 year. Essential.
            </>,
            <>
              <strong className="text-white">ci_src</strong>: remembers where you first came from (first-touch
              attribution), used to understand which pages bring people to the site.
            </>,
            <>
              <strong className="text-white">ci_consent</strong>: remembers your cookie choice (accepted or declined).
              1 year.
            </>,
            <>
              <strong className="text-white">Google Analytics (_ga*)</strong>: set only after you accept. Used for
              anonymous usage statistics.
            </>,
            <>
              <strong className="text-white">Browser localStorage</strong>: your chosen chess platform and email while
              you sign up (kept up to 72 hours), interface preferences, and a cache of award scans.
            </>,
          ]}
        />
        <p>
          You can change your choice at any time with the &ldquo;Cookie settings&rdquo; link in the footer. Declining
          analytics does not limit any feature.
        </p>
      </Section>

      <Section title="How long we keep data">
        <p>
          We keep your data while your account exists. When you delete your account, your games, analyses, reports,
          puzzle progress, sync records and profile are deleted. Payment records are kept, with the link to your account
          removed, because they may be needed for tax and refund purposes. Data already sent to third parties is governed
          by their own policies.
        </p>
        <p>We store feedback you send with your account, and it is deleted with the account.</p>
      </Section>

      <Section title="Your rights">
        <p>
          Under India&apos;s Digital Personal Data Protection Act, 2023, and similar rights for users in the EU/UK, you
          can:
        </p>
        <Bullets
          items={[
            <>
              <strong className="text-white">Access and export</strong> your data: use the Export page in the app.
            </>,
            <>
              <strong className="text-white">Correct</strong> your data: update your linked usernames in Settings, or
              email us for anything else.
            </>,
            <>
              <strong className="text-white">Delete</strong> your data: Settings &rarr; Delete account (password
              required). It takes effect immediately.
            </>,
            <>
              <strong className="text-white">Withdraw consent</strong>: change the cookie choice in the footer, remove
              your API key in Settings, or delete your account.
            </>,
            <>
              <strong className="text-white">Complain</strong>: write to our grievance contact below. If you are
              unsatisfied you may approach the Data Protection Board of India (or your local regulator).
            </>,
          ]}
        />
      </Section>

      <Section title="Children">
        <p>
          If you are under 18, you need the consent of a parent or guardian to use ChessInt. We do not knowingly collect
          data from children without it. If you think a child has signed up without consent, contact us and we will
          delete the account.
        </p>
      </Section>

      <Section title="Security">
        <p>
          Passwords are hashed, your API key is encrypted, and the sign-in cookie is HttpOnly. No system is perfectly
          secure; if you notice a problem, please tell us.
        </p>
      </Section>

      <Section title="Changes to this policy">
        <p>
          If we change this policy we will update the date at the top. For material changes we will make a visible notice
          on the site.
        </p>
      </Section>

      <Section title="Contact and grievance officer">
        <p>
          Udit Raj, Grievance Officer: <ContactEmail subject="ChessInt privacy request" />. See also{" "}
          <A href="/contact">Contact</A>.
        </p>
      </Section>
    </LegalPage>
  );
}
