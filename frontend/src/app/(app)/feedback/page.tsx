"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/page-kit";
import { api } from "@/lib/api";
import {
  areaFromPath, FEEDBACK_AREAS, FEEDBACK_KINDS, type FeedbackArea, type FeedbackKind,
} from "@/lib/feedback";
import { track } from "@/lib/wrapped/analytics";

// Areas that already have a sidebar label; the rest live in the feedback messages.
const NAV_LABELS: Partial<Record<FeedbackArea, string>> = {
  dashboard: "dashboard", games: "games", weaknesses: "weaknesses", report: "aiCoach",
  puzzles: "puzzles", openings: "openings", position: "positionAnalyzer", learn: "learnChess",
};

const MIN = 5;
const MAX = 2000;
const field =
  "w-full rounded-lg border border-gray-700/60 bg-ink-900 px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-400";
const primary =
  "rounded-lg bg-accent-500 px-5 py-2.5 text-sm font-semibold text-[#1a120c] hover:bg-accent-400 disabled:opacity-50 btn-press";

export default function FeedbackPage() {
  return (
    <Suspense fallback={null}>
      <FeedbackForm />
    </Suspense>
  );
}

function FeedbackForm() {
  const t = useTranslations("feedback");
  const nav = useTranslations("nav");
  const locale = useLocale();
  const from = useSearchParams().get("from");

  const [kind, setKind] = useState<FeedbackKind | "">("");
  const [area, setArea] = useState<FeedbackArea | "">(() => areaFromPath(from));
  const [message, setMessage] = useState("");
  const [canContact, setCanContact] = useState(false);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<"error" | "rateLimited" | null>(null);

  const length = message.trim().length;
  const kindError = tried && !kind;
  const messageError = tried && (length < MIN || length > MAX);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setFailure(null);
    if (!kind || length < MIN || length > MAX) return;
    setSending(true);
    try {
      await api.sendFeedback({
        kind,
        area: area || null,
        message: message.trim(),
        page: from?.startsWith("/") ? from.split(/[?#]/)[0].slice(0, 200) : null,
        locale,
        can_contact: canContact,
      });
      track("feedback_submit", { kind, area: area || null });
      setSent(true);
    } catch (err) {
      setFailure((err as { status?: number })?.status === 429 ? "rateLimited" : "error");
    } finally {
      setSending(false);
    }
  };

  const reset = () => {
    setKind("");
    setMessage("");
    setCanContact(false);
    setTried(false);
    setSent(false);
  };

  if (sent) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title={t("thanks")}
        action={<button type="button" onClick={reset} className={primary}>{t("sendAnother")}</button>}
      />
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <form onSubmit={onSubmit} noValidate className="surface-card space-y-5 p-4 sm:p-6">
        <fieldset aria-describedby={kindError ? "feedback-kind-error" : undefined}>
          <legend className="mb-2 text-sm font-semibold text-white">{t("kindLabel")}</legend>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_KINDS.map((k) => (
              <label
                key={k}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-sm focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-300 ${
                  kind === k
                    ? "border-accent-500/60 bg-accent-500/15 text-accent-300"
                    : "border-white/10 text-gray-300 hover:bg-white/[0.04]"
                }`}
              >
                <input
                  type="radio" name="kind" value={k} checked={kind === k}
                  onChange={() => setKind(k)} className="sr-only"
                />
                {t(`kinds.${k}`)}
              </label>
            ))}
          </div>
          {kindError && <p id="feedback-kind-error" className="mt-2 text-xs text-red-400">{t("kindRequired")}</p>}
        </fieldset>

        <div>
          <label htmlFor="feedback-area" className="mb-2 block text-sm font-semibold text-white">
            {t("areaLabel")}
          </label>
          <select id="feedback-area" value={area} onChange={(e) => setArea(e.target.value as FeedbackArea | "")} className={field}>
            <option value="">{t("areaNone")}</option>
            {FEEDBACK_AREAS.map((a) => (
              <option key={a} value={a}>
                {NAV_LABELS[a] ? nav(NAV_LABELS[a]) : t(`areas.${a}`)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="feedback-message" className="mb-2 block text-sm font-semibold text-white">
            {t("messageLabel")}
          </label>
          <textarea
            id="feedback-message" rows={6} value={message} required
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t(`placeholders.${kind || "none"}`)}
            aria-invalid={messageError}
            aria-describedby={messageError ? "feedback-message-error" : undefined}
            className={field}
          />
          <div className="mt-1 flex justify-between gap-3 text-xs">
            <p id="feedback-message-error" className="text-red-400">{messageError ? t("messageLength") : ""}</p>
            <p aria-hidden="true" className="shrink-0 text-gray-500">{length}/{MAX}</p>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-gray-300">
          <input type="checkbox" checked={canContact} onChange={(e) => setCanContact(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#dfa868]" />
          {t("canContact")}
        </label>

        {failure && <p role="alert" className="text-sm text-red-400">{t(failure)}</p>}

        <button type="submit" disabled={sending} className={primary}>
          {sending ? t("sending") : t("submit")}
        </button>
      </form>
    </div>
  );
}
