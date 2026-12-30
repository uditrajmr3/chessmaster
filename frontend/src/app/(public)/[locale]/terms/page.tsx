import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ContactEmail from "@/components/legal/ContactEmail";
import { A, Bullets, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "The terms for using ChessInt: eligibility, accounts, acceptable use, AI disclaimer, Premium, liability and governing law.",
  alternates: { canonical: "/terms" },
};

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <LegalPage
      title="Terms of Service"
      intro="By creating an account or using ChessInt you agree to these terms. If you do not agree, please do not use the service."
    >
      <Section title="Eligibility">
        <p>
          You must be 18 or older, or have the consent of a parent or guardian who agrees to these terms on your behalf.
        </p>
      </Section>

      <Section title="Your account">
        <p>
          Give accurate details and keep your password safe. You are responsible for activity on your account. You can
          delete your account at any time in Settings.
        </p>
      </Section>

      <Section title="Acceptable use">
        <Bullets
          items={[
            "Do not scrape, crawl or bulk-download the service, or overload it with automated requests.",
            "Do not attempt to break, probe or bypass security, limits or paywalls.",
            "Do not use ChessInt to harass others or to break the law.",
            "Do not link accounts that are not yours.",
          ]}
        />
        <p>We may limit or suspend accounts that break these rules.</p>
      </Section>

      <Section title="Lichess and Chess.com data">
        <p>
          Your games come from the public APIs of Lichess and Chess.com. ChessInt is independent and is not affiliated
          with or endorsed by either. Their data remains subject to their own terms, and availability depends on them.
        </p>
      </Section>

      <Section title="AI coach and analysis disclaimer">
        <p>
          Engine analysis, the AI coach and the position analyzer are tools to help you study. They are not professional
          coaching or advice, and they <strong className="text-white">can be wrong</strong>. Check anything important
          yourself. The AI coach is limited to 5 reports per rolling 30 days. With your own Anthropic API key
          saved, reports are unlimited and billed to that key.
        </p>
      </Section>

      <Section title="Premium">
        <p>
          Premium is a one-time payment of &#8377;149 that unlocks the position analyzer for 30 days. It does not
          auto-renew, so there is nothing to cancel. Refunds are covered in the <A href="/refund-policy">Refund Policy</A>.
          You can also use the position analyzer free with your own Anthropic API key.
        </p>
      </Section>

      <Section title="Open source">
        <p>
          The ChessInt source code is published under the MIT licence at{" "}
          <A href="https://github.com/uditrajmr3/chessmaster">GitHub</A>. The licence covers the code, not the hosted
          service, its name, or your data.
        </p>
      </Section>

      <Section title="Availability">
        <p>
          The service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. It may be unavailable, change, or
          have bugs. We do not promise it will be uninterrupted or error-free.
        </p>
      </Section>

      <Section title="Limitation of liability">
        <p>
          To the extent allowed by law, ChessInt and its operator are not liable for indirect or consequential loss, or
          for loss from relying on analysis or AI output. Our total liability for any claim is limited to the amount you
          paid us in the 12 months before the claim (zero for free use).
        </p>
      </Section>

      <Section title="Termination">
        <p>
          You can stop using ChessInt and delete your account at any time. We may suspend or end access for breach of
          these terms or to protect the service.
        </p>
      </Section>

      <Section title="Governing law">
        <p>These terms are governed by the laws of India. Courts in India have jurisdiction.</p>
      </Section>

      <Section title="Changes">
        <p>We may update these terms. The date at the top shows the latest version. Continued use means you accept it.</p>
      </Section>

      <Section title="Contact">
        <p>
          Questions: <ContactEmail subject="ChessInt terms question" /> or see <A href="/contact">Contact</A>. Also read
          our <A href="/privacy">Privacy Policy</A>.
        </p>
      </Section>
    </LegalPage>
  );
}
