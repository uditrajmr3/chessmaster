"use client";

// Owner-only: hardcoded English by design (same as the admin page).
import { useState } from "react";
import { api } from "@/lib/api";

export default function WrappedBlockForm() {
  const [platform, setPlatform] = useState<"chesscom" | "lichess">("chesscom");
  const [username, setUsername] = useState("");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | "ok" | "err">("idle");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("busy");
    try {
      await api.adminWrappedBlock({ platform, username: username.trim(), reason });
      setStatus("ok");
      setUsername("");
      setReason("");
    } catch {
      setStatus("err");
    }
  }

  const field = "rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-sm text-white";
  return (
    <section>
      <h2 className="mb-2 text-sm font-medium text-white">Block a Wrapped username</h2>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <select aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value as "chesscom" | "lichess")} className={field}>
          <option value="chesscom">chesscom</option>
          <option value="lichess">lichess</option>
        </select>
        <input aria-label="Username" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" className={field} />
        <input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="reason (optional)" className={field} />
        <button type="submit" disabled={status === "busy"} className="rounded-lg px-3 py-1.5 text-sm hover:bg-white/5 disabled:opacity-40">Block</button>
      </form>
      {status === "ok" && <p role="status" className="mt-2 text-sm text-green-400">Blocked.</p>}
      {status === "err" && <p role="alert" className="mt-2 text-sm text-red-400">Could not block that username.</p>}
    </section>
  );
}
