"use client";

// Owner-only: hardcoded English by design, like the rest of the admin page.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/feedback";
import type { AdminFeedbackPage } from "@/lib/types";

const istDateTime = (v: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(v));

const control = "rounded-lg border border-white/10 bg-ink-900 px-2 py-1.5 text-sm text-white";

function Counts({ label, counts }: { label: string; counts: Record<string, number> }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
      <span className="uppercase tracking-wide text-gray-500">{label}</span>
      {Object.entries(counts).map(([key, n]) => (
        <span key={key} className="rounded-md bg-white/5 px-2 py-1">{`${key}: ${n}`}</span>
      ))}
    </div>
  );
}

export default function FeedbackSection() {
  const [data, setData] = useState<AdminFeedbackPage | null>(null);
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    api.adminFeedback({ kind, status, page })
      .then((d) => live && setData(d))
      .catch(() => live && setError("Could not load feedback."));
    return () => { live = false; };
  }, [kind, status, page, reload]);

  const changeStatus = async (id: number, next: FeedbackStatus) => {
    setError("");
    try {
      await api.adminSetFeedbackStatus(id, next);
      setReload((n) => n + 1);
    } catch {
      setError("Could not update the status.");
    }
  };

  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-sm font-medium text-white">Feedback</h2>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {data && (
        <>
          <Counts label="By kind" counts={data.by_kind} />
          <Counts label="By area" counts={data.by_area} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <select aria-label="Filter by kind" className={control} value={kind}
          onChange={(e) => { setKind(e.target.value); setPage(1); }}>
          <option value="">All kinds</option>
          {FEEDBACK_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <select aria-label="Filter by status" className={control} value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <ul className="space-y-2">
        {data?.items.map((f) => (
          <li key={f.id} className="rounded-xl border border-white/6 p-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
              <span>{istDateTime(f.created_at)} IST</span>
              <span className="text-accent-300">{f.kind}</span>
              <span>{f.area ?? "no area"}</span>
              {f.page && <span className="break-all">{f.page}</span>}
              <span className="break-all">{f.email ?? "no email"}</span>
              {f.can_contact && (
                <span className="rounded-md bg-green-500/15 px-2 py-0.5 text-green-400">OK to email</span>
              )}
              <select aria-label={`Status of feedback ${f.id}`} className={`${control} ml-auto`} value={f.status}
                onChange={(e) => changeStatus(f.id, e.target.value as FeedbackStatus)}>
                {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-200">{f.message}</p>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between text-sm text-gray-400">
        <span>{data ? `${data.total} items · page ${page} of ${lastPage}` : ""}</span>
        <div className="flex gap-2">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous feedback page" className="rounded-lg px-3 py-1.5 hover:bg-white/5 disabled:opacity-40">Prev</button>
          <button disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)} aria-label="Next feedback page" className="rounded-lg px-3 py-1.5 hover:bg-white/5 disabled:opacity-40">Next</button>
        </div>
      </div>
    </section>
  );
}
