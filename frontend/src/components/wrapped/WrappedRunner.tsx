"use client";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { USERNAME_RE } from "@/lib/wrapped/constants";
import { track } from "@/lib/wrapped/analytics";
import type { Platform } from "@/lib/wrapped/types";
import { useWrapped } from "@/lib/wrapped/useWrapped";
import Story from "./Story";

function EmptyState({ kind, username, platform }: { kind: string; username: string; platform: Platform | null }) {
  const t = useTranslations("wrapped.state");
  const other: Platform = platform === "lichess" ? "chesscom" : "lichess";
  const otherName = other === "chesscom" ? "Chess.com" : "Lichess";
  const shown = username.length <= 50 ? username : "";
  return (
    <div className="mx-auto w-full max-w-md px-4 py-16 text-center" role="status">
      <h1 className="text-2xl font-bold text-white [overflow-wrap:anywhere]">{t(`${kind}Title`, { username: shown })}</h1>
      <p className="mt-3 text-gray-300">{t(`${kind}Body`)}</p>
      <div className="mt-6 flex flex-col items-center gap-3">
        {kind === "notfound" && platform && shown && (
          <Link href={`/wrapped/${other}/${encodeURIComponent(shown)}`}
            className="inline-flex min-h-11 items-center rounded-lg border border-[#dfa868] px-4 text-sm font-semibold text-[#dfa868]">
            {t("tryOther", { platform: otherName })}
          </Link>
        )}
        {(kind === "limited" || kind === "error") && (
          <button type="button" onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center rounded-lg border border-[#dfa868] px-4 text-sm font-semibold text-[#dfa868]">
            {t("retry")}
          </button>
        )}
        <Link href="/wrapped" className="text-sm text-gray-300 underline underline-offset-4">{t("home")}</Link>
      </div>
    </div>
  );
}

function Loaded({ platform, username }: { platform: Platform; username: string }) {
  const w = useWrapped(platform, username);
  if (!w.record && ["notfound", "empty"].includes(w.state)) return <EmptyState kind="notfound" username={username} platform={platform} />;
  if (!w.record && w.state === "limited") return <EmptyState kind="limited" username={username} platform={platform} />;
  if (!w.record && w.state === "blocked") return <EmptyState kind="blocked" username={username} platform={platform} />;
  if (!w.record && w.state === "error") return <EmptyState kind="error" username={username} platform={platform} />;
  return (
    <div className="mx-auto w-full px-2 py-4 sm:px-4">
      <Story
        record={w.record} platform={platform} username={username}
        wins={w.wins} engineRunning={w.engineRunning} progress={w.progress}
        linkSaved={w.linkSaved} canRefresh={w.canRefresh} onRefresh={w.refresh}
        onSlideView={(i) => track("wrapped_slide_view", { index: i })}
      />
    </div>
  );
}

export default function WrappedRunner({ platform, username }: { platform: string; username: string }) {
  if ((platform !== "chesscom" && platform !== "lichess") || !USERNAME_RE.test(username)) {
    return <EmptyState kind="invalid" username="" platform={null} />;
  }
  return <Loaded platform={platform} username={username} />;
}
