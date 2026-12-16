"use client";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { USERNAME_RE } from "@/lib/wrapped/constants";
import type { Platform } from "@/lib/wrapped/types";

export default function WrappedEntry() {
  const t = useTranslations("wrapped.landing");
  const router = useRouter();
  const [platform, setPlatform] = useState<Platform>("chesscom");
  const [name, setName] = useState("");
  const [invalid, setInvalid] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    const u = name.trim().toLowerCase();
    if (!USERNAME_RE.test(u)) { setInvalid(true); return; }
    router.push(`/wrapped/${platform}/${encodeURIComponent(u)}`);
  }

  const seg = (p: Platform) =>
    `min-h-11 flex-1 rounded-lg border px-3 text-sm font-semibold ${
      platform === p ? "border-[#dfa868] bg-[#dfa868] text-[#080d14]" : "border-white/20 text-gray-200"
    }`;

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="text-3xl font-bold text-white sm:text-4xl">{t("h1")}</h1>
      <p className="mt-3 text-gray-300">{t("sub")}</p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <fieldset>
          <legend className="mb-2 text-sm text-gray-300">{t("platformLabel")}</legend>
          <div className="flex gap-2">
            <button type="button" aria-pressed={platform === "chesscom"} className={seg("chesscom")} onClick={() => setPlatform("chesscom")}>
              {t("chesscom")}
            </button>
            <button type="button" aria-pressed={platform === "lichess"} className={seg("lichess")} onClick={() => setPlatform("lichess")}>
              {t("lichess")}
            </button>
          </div>
        </fieldset>
        <div>
          <label htmlFor="wrapped-username" className="mb-2 block text-sm text-gray-300">{t("usernameLabel")}</label>
          <input id="wrapped-username" value={name} autoComplete="off" autoCapitalize="none" spellCheck={false}
            onChange={(e) => { setName(e.target.value); setInvalid(false); }}
            placeholder={t("usernamePlaceholder")} aria-invalid={invalid} aria-describedby={invalid ? "wrapped-username-err" : undefined}
            className="min-h-11 w-full rounded-lg border border-white/20 bg-[#080d14] px-3 text-base text-white placeholder:text-gray-500" />
          {invalid && <p id="wrapped-username-err" role="alert" className="mt-2 text-sm text-amber-300">{t("invalid")}</p>}
        </div>
        <button type="submit" className="min-h-11 w-full rounded-lg bg-[#dfa868] px-4 font-semibold text-[#080d14]">
          {t("submit")}
        </button>
      </form>
      <p className="mt-4 text-xs text-gray-400">{t("note")}</p>
    </div>
  );
}
