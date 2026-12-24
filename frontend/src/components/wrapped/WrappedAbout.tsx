import { getTranslations } from "next-intl/server";
import { Link as LocaleLink } from "@/i18n/navigation";

const QS = [1, 2, 3, 4, 5, 6] as const;

// Server component: crawlers get the explainer, the FAQ and the FAQPage JSON-LD in the HTML.
export default async function WrappedAbout({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "wrapped.about" });
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: QS.map((n) => ({
      "@type": "Question",
      name: t(`q${n}`),
      acceptedAnswer: { "@type": "Answer", text: t(`a${n}`) },
    })),
  };
  return (
    <section className="mx-auto w-full max-w-md px-4 pb-16 text-gray-300 [overflow-wrap:anywhere]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <h2 className="text-xl font-semibold text-white">{t("h2")}</h2>
      <p className="mt-3 text-sm leading-relaxed">{t("p1")}</p>
      <p className="mt-3 text-sm leading-relaxed">{t("p2")}</p>
      <p className="mt-3 text-sm leading-relaxed">{t("p3")}</p>
      <h2 className="mt-8 text-xl font-semibold text-white">{t("faqTitle")}</h2>
      <dl className="mt-3 space-y-5">
        {QS.map((n) => (
          <div key={n}>
            <dt className="text-sm font-semibold text-white">{t(`q${n}`)}</dt>
            <dd className="mt-1 text-sm leading-relaxed">
              {t(`a${n}`)}
              {n === 6 && (
                <>
                  {" "}
                  <LocaleLink href="/contact?topic=wrapped-removal" className="text-[#dfa868] underline underline-offset-4">
                    {t("removeLink")}
                  </LocaleLink>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
