// Weekly insights report for published Instagram posts (read-only Graph API calls).
//   tsx src/insights.ts [--json-only]
// Writes out/insights-<YYYY-MM-DD UTC>.json and prints a compact summary (for Telegram).
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const GRAPH = "https://graph.facebook.com/v23.0";
const OUT = resolve(import.meta.dirname, "../out");
const PUBLISHED = join(OUT, "published.json");

let SECRET = "";
const redact = (s: string) => (SECRET ? s.split(SECRET).join("[REDACTED]") : s);
const log = (...a: unknown[]) => console.log(redact(a.map(String).join(" ")));
const warn = (...a: unknown[]) => console.error(redact(a.map(String).join(" ")));

function loadEnv(): { token: string; userId: string } {
  if (process.env.IG_ACCESS_TOKEN && process.env.IG_USER_ID) return { token: process.env.IG_ACCESS_TOKEN, userId: process.env.IG_USER_ID };
  const txt = readFileSync(process.env.IG_ENV_FILE || join(homedir(), "secure/api-key/instagram.env"), "utf8");
  const m: Record<string, string> = {};
  for (const line of txt.split("\n")) {
    const t = line.trim().replace(/^export\s+/, "");
    const i = t.indexOf("=");
    if (i > 0 && !t.startsWith("#")) m[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  if (!m.IG_ACCESS_TOKEN || !m.IG_USER_ID) throw new Error("IG_ACCESS_TOKEN / IG_USER_ID missing in env file");
  return { token: m.IG_ACCESS_TOKEN, userId: m.IG_USER_ID };
}

async function graph(path: string, token: string, params: Record<string, string> = {}): Promise<any> {
  const url = new URL(GRAPH + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${token}` } });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error ?? {};
    throw new Error(redact(`Graph GET ${path} -> HTTP ${res.status}: ${e.message ?? "unknown"} (code ${e.code ?? "?"}, subcode ${e.error_subcode ?? "-"})`));
  }
  return json;
}

const REEL_METRICS = ["reach", "saved", "shares", "likes", "comments", "total_interactions", "views", "ig_reels_avg_watch_time"];
const FEED_METRICS = ["reach", "saved", "shares", "likes", "comments", "total_interactions", "views", "follows", "profile_visits"];

type Metrics = Record<string, number | null>;

function parseInsights(json: any, into: Metrics) {
  for (const d of json.data ?? []) {
    const v = d.values?.[0]?.value ?? d.total_value?.value;
    into[d.name] = typeof v === "number" ? v : null;
  }
}

async function fetchInsights(mediaId: string, metrics: string[], token: string, slug: string): Promise<Metrics> {
  const out: Metrics = {};
  try {
    parseInsights(await graph(`/${mediaId}/insights`, token, { metric: metrics.join(",") }), out);
  } catch (e) {
    warn(`[${slug}] batched insights failed, retrying singly: ${(e as Error).message}`);
    for (const m of metrics) {
      try {
        parseInsights(await graph(`/${mediaId}/insights`, token, { metric: m }), out);
      } catch (e2) {
        warn(`[${slug}] metric ${m} failed: ${(e2 as Error).message}`);
      }
    }
  }
  for (const m of metrics) if (!(m in out)) out[m] = null;
  return out;
}

async function main() {
  const jsonOnly = process.argv.includes("--json-only");
  if (!existsSync(PUBLISHED)) throw new Error(`missing ${PUBLISHED}`);
  const published: { slug: string; media_id: string; permalink: string; published_at: string }[] = JSON.parse(readFileSync(PUBLISHED, "utf8"));
  const { token, userId } = loadEnv();
  SECRET = token;

  const acct = await graph(`/${userId}`, token, { fields: "followers_count,media_count" });
  const account = { followers_count: acct.followers_count ?? null, media_count: acct.media_count ?? null };

  const now = Date.now();
  const posts: any[] = [];
  let insightsAnyOk = false;
  for (const p of [...published].sort((a, b) => a.published_at.localeCompare(b.published_at))) {
    let type = "unknown";
    let metrics: Metrics = {};
    let info: any = {};
    try {
      info = await graph(`/${p.media_id}`, token, { fields: "media_type,media_product_type,like_count,comments_count,timestamp" });
      const isReel = info.media_product_type === "REELS";
      type = isReel ? "reel" : info.media_type === "CAROUSEL_ALBUM" ? "carousel" : String(info.media_type ?? "unknown").toLowerCase();
      metrics = await fetchInsights(p.media_id, isReel ? REEL_METRICS : FEED_METRICS, token, p.slug);
      if (Object.values(metrics).some((v) => v != null)) insightsAnyOk = true;
      // Insights denied (missing instagram_manage_insights): fall back to public media counts.
      if (metrics.likes == null && info.like_count != null) metrics.likes = info.like_count;
      if (metrics.comments == null && info.comments_count != null) metrics.comments = info.comments_count;
    } catch (e) {
      warn(`[${p.slug}] media fetch failed: ${(e as Error).message}`);
    }
    posts.push({
      slug: p.slug,
      permalink: p.permalink,
      published_at: p.published_at,
      type,
      hours_live: Math.round((now - Date.parse(p.published_at)) / 36e5),
      metrics,
    });
  }

  const date = new Date(now).toISOString().slice(0, 10);
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `insights-${date}.json`);
  writeFileSync(file, JSON.stringify({ generated_at: new Date(now).toISOString(), account, posts }, null, 2) + "\n");

  if (jsonOnly) return;
  const lines = [`IG weekly insights ${date} — followers ${account.followers_count ?? "?"}`];
  for (const p of posts) {
    const m = p.metrics as Metrics;
    const parts: string[] = [];
    const add = (label: string, k: string) => { if (m[k] != null) parts.push(`${label} ${m[k]}`); };
    add("reach", "reach"); add("saves", "saved"); add("shares", "shares"); add("likes", "likes"); add("comments", "comments"); add("follows", "follows");
    lines.push(`${p.slug} [${p.type}] ${parts.join(" · ")}`.trimEnd());
  }
  const top = (k: string) => posts.filter((p) => p.metrics[k] != null).sort((a, b) => b.metrics[k] - a.metrics[k]).slice(0, 3).map((p) => p.slug).join(", ") || "n/a";
  lines.push(`Top by saves: ${top("saved")}`);
  lines.push(`Top by reach: ${top("reach")}`);
  if (!insightsAnyOk && posts.length > 0) lines.push("NOTE: insights permission missing (instagram_manage_insights) — reach/saves/shares unavailable");
  log(lines.join("\n").slice(0, 3500));
}

main().catch((e) => {
  console.error(redact(`insights failed: ${(e as Error).message}`));
  process.exit(1);
});
