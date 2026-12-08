import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ContactEmail from "@/components/legal/ContactEmail";
import { A, Bullets, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Contact",
  description: "How to reach ChessInt for support, refunds, privacy requests and grievances.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <LegalPage title="Contact" intro="ChessInt is run by one person, Udit Raj. Email is the best way to reach us.">
      <Section title="Email">
        <p>
          <ContactEmail subject="ChessInt support" />
        </p>
        <p>We aim to reply within about 2 business days.</p>
      </Section>

      <Section title="What to include">
        <Bullets
          items={[
            "The email of your ChessInt account (never your password).",
            "What you were trying to do and what happened. Screenshots help.",
            "For refunds: your order or payment id (see the Refund Policy).",
            "For privacy requests: what you want (export, correction, deletion, withdrawal of consent).",
          ]}
        />
        <p>
          You can delete your account yourself in Settings, and export your data from the Export page, without
          contacting us.
        </p>
      </Section>

      <Section title="Grievance officer">
        <p>
          Udit Raj, independent developer, India. Reach him at the email above with &ldquo;Grievance&rdquo; in the
          subject. More about him at <A href="https://uditraj.site">uditraj.site</A>.
        </p>
      </Section>

      <Section title="Policies">
        <p>
          <A href="/privacy">Privacy</A> &middot; <A href="/terms">Terms</A> &middot;{" "}
          <A href="/refund-policy">Refunds</A> &middot; <A href="/data-sharing">Data sharing</A>
        </p>
      </Section>
    </LegalPage>
  );
}
