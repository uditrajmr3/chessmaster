import { getTranslations } from "next-intl/server";
import { Link as LocaleLink } from "@/i18n/navigation";

const TOOLS = [
  { href: "/game-review", key: "gameReview" },
  { href: "/chess-analysis", key: "analysis" },
  { href: "/chess-weakness-analyzer", key: "weakness" },
  { href: "/chess-opening-analyzer", key: "opening" },
  { href: "/chess-rating-predictor", key: "rating" },
  { href: "/chess-opponent-scout", key: "scout" },
  { href: "/chess-com-game-review-alternative", key: "compare" },
] as const;

export default async function RelatedTools({ exclude }: { exclude?: string }) {
  const t = await getTranslations("relatedTools");
  const items = TOOLS.filter((tool) => tool.href !== exclude);
  return (
    <>
      <h2 className="font-display mt-14 text-2xl font-semibold text-white">{t("heading")}</h2>
      <ul className="mt-4 space-y-3">
        {items.map((tool) => (
          <li key={tool.href} className="surface-card p-4">
            <LocaleLink
              href={tool.href}
              className="font-display font-semibold text-accent-300 underline underline-offset-4 hover:text-accent-200"
            >
              {t(`${tool.key}Label`)}
            </LocaleLink>
            <span className="text-gray-400"> — {t(`${tool.key}Desc`)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
