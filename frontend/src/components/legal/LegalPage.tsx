import type { ReactNode } from "react";

export const LAST_UPDATED = "30 December 2026";

export function LegalPage({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 pb-28">
      <p className="font-mono text-xs tracking-[0.25em] text-accent-400 uppercase">ChessInt</p>
      <h1 className="font-display mt-3 text-4xl font-semibold text-white">{title}</h1>
      <p className="mt-2 text-sm text-gray-500">Last updated: {LAST_UPDATED}</p>
      {intro && <p className="mt-6 leading-relaxed text-gray-400">{intro}</p>}
      {children}
    </main>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8">
      <h2 className="font-display mt-10 text-2xl font-semibold text-white">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-gray-400">{children}</div>
    </section>
  );
}

export function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((it, i) => (
        <li key={i}>{it}</li>
      ))}
    </ul>
  );
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  const external = /^https?:/.test(href);
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="text-accent-300 underline underline-offset-4 hover:text-accent-200"
    >
      {children}
    </a>
  );
}
