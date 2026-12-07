import { Link as LocaleLink } from "@/i18n/navigation";

const TOOLS = [
  { href: "/game-review", label: "Free chess game review", desc: "Every move classified, Brilliant to Blunder." },
  { href: "/chess-analysis", label: "Free chess analysis", desc: "Your whole game history, analyzed." },
  { href: "/chess-weakness-analyzer", label: "Chess weakness analyzer", desc: "The mistakes you keep repeating." },
  { href: "/chess-opening-analyzer", label: "Chess opening analyzer", desc: "How you score with each opening." },
  { href: "/chess-rating-predictor", label: "Chess rating predictor", desc: "Where your rating is heading." },
  { href: "/chess-opponent-scout", label: "Chess opponent scout", desc: "What your next opponent usually plays." },
] as const;

export default function RelatedTools({ exclude }: { exclude?: string }) {
  const items = TOOLS.filter((t) => t.href !== exclude);
  return (
    <>
      <h2 className="font-display mt-14 text-2xl font-semibold text-white">Related tools</h2>
      <ul className="mt-4 space-y-3">
        {items.map((t) => (
          <li key={t.href} className="surface-card p-4">
            <LocaleLink
              href={t.href}
              className="font-display font-semibold text-accent-300 underline underline-offset-4 hover:text-accent-200"
            >
              {t.label}
            </LocaleLink>
            <span className="text-gray-400"> — {t.desc}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
