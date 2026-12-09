// Publish one post to Instagram via the Graph API.
//   tsx src/publish.ts <slug> [--approve <slug>] [--keep-remote]
// Without a matching --approve this is a DRY RUN: validate + convert + print plan, no upload, no API writes.
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readJson } from "./util.ts";

const GRAPH = "https://graph.facebook.com/v23.0";
const HOST = "oracle";
const REMOTE_ROOT = "/var/www/ig-media";
const PUBLIC_BASE = "https://chessmaster.cyou/ig-media";
const LOCAL_DIR = process.env.IG_MEDIA_LOCAL_DIR || "";
const OUT = resolve(import.meta.dirname, "../out");
const PUBLISHED = join(OUT, "published.json");

let SECRET = "";
const redact = (s: string) => (SECRET ? s.split(SECRET).join("[REDACTED]") : s);
const log = (...a: unknown[]) => console.log(redact(a.map(String).join(" ")));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

async function graph(method: "GET" | "POST", path: string, token: string, params: Record<string, string> = {}): Promise<any> {
  const url = new URL(GRAPH + path);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let body: URLSearchParams | undefined;
  if (method === "GET") for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  else body = new URLSearchParams(params);
  const res = await fetch(url, { method, headers, body });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error ?? {};
    throw new Error(redact(`Graph ${method} ${path} -> HTTP ${res.status}: ${e.message ?? "unknown"} (code ${e.code ?? "?"}, subcode ${e.error_subcode ?? "-"})`));
  }
  return json;
}

const probe = (f: string): any =>
  JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", f], { encoding: "utf8" }));

interface Plan {
  slug: string;
  kind: "carousel" | "reel";
  dir: string;
  caption: string;
  alt: string;
  files: { local: string; name: string; bytes: number }[]; // converted/ready uploads
  video?: string;
  cover?: string;
  notes: string[];
}

function findDir(slug: string): string {
  const d = readdirSync(OUT).filter((n) => n.endsWith(`-${slug}`) && statSync(join(OUT, n)).isDirectory());
  if (d.length !== 1) throw new Error(`expected exactly one out dir for slug "${slug}", found ${d.length}`);
  return join(OUT, d[0]);
}

let imTools: { convert: string[]; identify: string[] } | undefined;
function im() {
  if (!imTools) {
    let hasMagick = true;
    try {
      execFileSync("sh", ["-c", "command -v magick"], { stdio: "ignore" });
    } catch {
      hasMagick = false;
    }
    imTools = hasMagick ? { convert: ["magick"], identify: ["magick", "identify"] } : { convert: ["convert"], identify: ["identify"] };
  }
  return imTools;
}

function toJpeg(src: string, dst: string) {
  const [cmd, ...pre] = im().convert;
  execFileSync(cmd, [...pre, src, "-colorspace", "sRGB", "-strip", "-background", "white", "-alpha", "remove", "-alpha", "off", "-quality", "92", dst]);
}

function buildPlan(slug: string): Plan {
  const dir = findDir(slug);
  const caption = readFileSync(join(dir, "caption.txt"), "utf8").trim();
  const alt = existsSync(join(dir, "alt.txt")) ? readFileSync(join(dir, "alt.txt"), "utf8").trim() : "";
  const notes: string[] = [];
  const errs: string[] = [];
  if (caption.length > 2200) errs.push(`caption ${caption.length} > 2200`);
  const tags = (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
  if (tags > 30) errs.push(`hashtags ${tags} > 30`);
  notes.push(`caption ${caption.length} chars, ${tags} hashtags, alt ${alt.length} chars`);
  const tmp = mkdtempSync(join(tmpdir(), "ig-pub-"));
  const files: Plan["files"] = [];
  const plan: Plan = { slug, kind: "carousel", dir, caption, alt, files, notes };

  if (existsSync(join(dir, "reel.mp4"))) {
    plan.kind = "reel";
    const mp4 = join(dir, "reel.mp4");
    const p = probe(mp4);
    const v = p.streams.find((s: any) => s.codec_type === "video");
    const a = p.streams.find((s: any) => s.codec_type === "audio");
    const dur = Number(p.format.duration);
    if (!v || v.codec_name !== "h264") errs.push(`video codec ${v?.codec_name}`);
    if (!a || a.codec_name !== "aac") errs.push(`audio codec ${a?.codec_name}`);
    if (v && Math.abs(v.width / v.height - 9 / 16) > 0.01) errs.push(`aspect ${v.width}x${v.height} not 9:16`);
    if (!(dur >= 3 && dur <= 90)) errs.push(`duration ${dur}s outside 3-90`);
    notes.push(`reel ${v?.width}x${v?.height} ${dur.toFixed(1)}s`);
    const cover = join(tmp, "cover.jpg");
    toJpeg(join(dir, "cover.png"), cover);
    plan.video = mp4;
    plan.cover = cover;
    files.push({ local: mp4, name: "reel.mp4", bytes: statSync(mp4).size }, { local: cover, name: "cover.jpg", bytes: statSync(cover).size });
  } else {
    const slides = readdirSync(dir).filter((n) => /^slide-\d+\.png$/.test(n)).sort((a, b) => parseInt(a.slice(6)) - parseInt(b.slice(6)));
    if (slides.length < 2 || slides.length > 10) errs.push(`slides ${slides.length} outside 2-10`);
    for (const s of slides) {
      const dst = join(tmp, s.replace(".png", ".jpg"));
      toJpeg(join(dir, s), dst);
      const id = JSON.parse((() => {
        const [cmd, ...pre] = im().identify;
        return execFileSync(cmd, [...pre, "-format", '{"w":%w,"h":%h,"f":"%m"}', dst], { encoding: "utf8" });
      })());
      if (id.w !== 1080 || id.h !== 1350 || id.f !== "JPEG") errs.push(`${s}: ${id.w}x${id.h} ${id.f}, need JPEG 1080x1350`);
      files.push({ local: dst, name: s.replace(".png", ".jpg"), bytes: statSync(dst).size });
    }
    notes.push(`${slides.length} slides`);
  }
  if (errs.length) throw new Error(`validation failed for ${slug}: ${errs.join("; ")}`);
  return plan;
}

const ssh = (cmd: string) => execFileSync("ssh", [HOST, cmd], { encoding: "utf8" });

// Media-host helpers: local filesystem when IG_MEDIA_LOCAL_DIR is set, else ssh/scp.
const mediaRoot = () => LOCAL_DIR || REMOTE_ROOT;
function mkdirRemote(dir: string) {
  if (LOCAL_DIR) {
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o755);
  } else ssh(`mkdir -p ${dir}`);
}
function putFile(local: string, dir: string, name: string) {
  if (LOCAL_DIR) {
    copyFileSync(local, join(dir, name));
    chmodSync(join(dir, name), 0o644);
  } else execFileSync("scp", ["-q", local, `${HOST}:${dir}/${name}`]);
}
function rmRemote(dir: string) {
  if (LOCAL_DIR) rmSync(dir, { recursive: true, force: true });
  else ssh(`rm -rf ${dir}`);
}
function existsRemote(dir: string): boolean {
  if (LOCAL_DIR) return existsSync(dir);
  return ssh(`test -e ${dir} && echo present || echo gone`).trim() === "present";
}

async function head(url: string): Promise<number> {
  const r = await fetch(url, { method: "HEAD" });
  return r.status;
}

async function pollStatus(id: string, token: string, maxMs: number, everyMs: number) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const s = await graph("GET", `/${id}`, token, { fields: "status_code,status" });
    log(`  status ${id}: ${s.status_code}`);
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`container ${id} ${s.status_code}: ${s.status ?? ""}`);
    await sleep(everyMs);
  }
  throw new Error(`container ${id} not FINISHED within ${maxMs / 1000}s`);
}

async function publish(plan: Plan, keepRemote: boolean) {
  const { token, userId } = loadEnv();
  SECRET = token;
  const published: any[] = existsSync(PUBLISHED) ? readJson(PUBLISHED) : [];
  if (published.some((p) => p.slug === plan.slug)) throw new Error(`slug ${plan.slug} already in published.json; refusing`);

  const lim = await graph("GET", `/${userId}/content_publishing_limit`, token, { fields: "quota_usage,config" });
  const usage = lim.data?.[0]?.quota_usage;
  log(`publishing quota_usage=${usage}`);
  if (typeof usage === "number" && usage >= 25) throw new Error(`quota_usage ${usage} >= 25`);

  const rdir = randomBytes(16).toString("hex");
  const remote = `${mediaRoot()}/${rdir}`;
  const base = `${PUBLIC_BASE}/${rdir}`;
  let uploaded = false;
  try {
    mkdirRemote(remote);
    uploaded = true;
    for (const f of plan.files) putFile(f.local, remote, f.name);
    for (const f of plan.files) {
      const st = await head(`${base}/${f.name}`);
      if (st !== 200) throw new Error(`HEAD ${f.name} returned ${st}`);
    }
    log("remote files up, HEAD 200");

    let publishId: string;
    if (plan.kind === "carousel") {
      const children: string[] = [];
      let altOk = true;
      for (const f of plan.files) {
        const params: Record<string, string> = { image_url: `${base}/${f.name}`, is_carousel_item: "true" };
        let r: any;
        if (altOk && plan.alt) {
          try {
            r = await graph("POST", `/${userId}/media`, token, { ...params, alt_text: plan.alt.slice(0, 1000) });
          } catch (e) {
            log(`alt_text rejected (${(e as Error).message}); retrying without alt_text`);
            altOk = false;
          }
        }
        r ??= await graph("POST", `/${userId}/media`, token, params);
        children.push(r.id);
        log(`  child ${f.name} -> ${r.id}`);
      }
      for (const c of children) await pollStatus(c, token, 120_000, 3000);
      const cont = await graph("POST", `/${userId}/media`, token, { media_type: "CAROUSEL", children: children.join(","), caption: plan.caption });
      await pollStatus(cont.id, token, 180_000, 5000);
      publishId = cont.id;
    } else {
      const cont = await graph("POST", `/${userId}/media`, token, {
        media_type: "REELS",
        video_url: `${base}/reel.mp4`,
        cover_url: `${base}/cover.jpg`,
        caption: plan.caption,
        share_to_feed: "true",
      });
      await pollStatus(cont.id, token, 360_000, 10_000);
      publishId = cont.id;
    }
    const pub = await graph("POST", `/${userId}/media_publish`, token, { creation_id: publishId });
    const info = await graph("GET", `/${pub.id}`, token, { fields: "permalink,timestamp" });
    published.push({ slug: plan.slug, media_id: pub.id, permalink: info.permalink, published_at: info.timestamp });
    writeFileSync(PUBLISHED, JSON.stringify(published, null, 2));
    log(`PUBLISHED ${plan.slug}: ${info.permalink}`);
  } finally {
    if (uploaded && !keepRemote) {
      try {
        rmRemote(remote);
        log(`remote dir ${existsRemote(remote) ? "present" : "gone"}`);
      } catch (e) {
        log(`WARNING remote cleanup failed: ${(e as Error).message}`);
      }
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const slug = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--approve");
  if (!slug) throw new Error("usage: tsx src/publish.ts <slug> [--approve <slug>] [--keep-remote]");
  const ai = args.indexOf("--approve");
  const approved = ai >= 0 && args[ai + 1] === slug;
  const plan = buildPlan(slug);
  log(`== ${approved ? "PUBLISH" : "DRY RUN"}: ${slug} (${plan.kind}) ==`);
  log(`dir: ${plan.dir}`);
  for (const n of plan.notes) log(`  ${n}`);
  for (const f of plan.files) log(`  file ${f.name} ${(f.bytes / 1024).toFixed(0)} KB`);
  log(`  alt: ${plan.alt.slice(0, 120).replace(/\n/g, " ")}${plan.alt.length > 120 ? "..." : ""}`);
  if (!approved) {
    log("dry run only: no upload, no API writes. Add --approve " + slug + " to publish.");
    return;
  }
  await publish(plan, args.includes("--keep-remote"));
}

main().catch((e) => {
  console.error(redact(String(e?.message ?? e)));
  process.exit(1);
});
