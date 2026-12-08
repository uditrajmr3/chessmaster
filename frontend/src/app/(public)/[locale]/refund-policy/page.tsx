import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ContactEmail from "@/components/legal/ContactEmail";
import { A, Bullets, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Refund Policy",
  description:
    "ChessInt Premium refunds: available if the paid feature failed, requested within 7 days of purchase. How to ask and how long it takes.",
  alternates: { canonical: "/refund-policy" },
};

export default async function RefundPolicyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <LegalPage
      title="Refund Policy"
      intro="Premium is a one-time payment of ₹149 that unlocks the position analyzer for 30 days. It does not auto-renew, so there is nothing to cancel."
    >
      <Section title="When we refund">
        <p>
          We refund Premium <strong className="text-white">only if the paid feature failed</strong>, meaning a technical
          failure where the position analyzer did not work for you, and you ask within{" "}
          <strong className="text-white">7 days of purchase</strong>. We do not refund for change of mind or for results
          you are unhappy with when the feature worked.
        </p>
      </Section>

      <Section title="How to request">
        <p>
          Email <ContactEmail subject="ChessInt refund request" /> with:
        </p>
        <Bullets
          items={[
            "Your order id or Razorpay payment id.",
            "The email of your ChessInt account.",
            "A short description of what went wrong. We may ask for a screenshot.",
          ]}
        />
      </Section>

      <Section title="What happens next">
        <p>
          We reply with a decision within 3 business days. Approved refunds are processed manually through Razorpay to
          your original payment method and usually reach you in 5&ndash;7 business days.
        </p>
      </Section>

      <Section title="Questions">
        <p>
          See <A href="/contact">Contact</A> or the <A href="/terms">Terms</A>.
        </p>
      </Section>
    </LegalPage>
  );
}
