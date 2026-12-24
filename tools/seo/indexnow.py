#!/usr/bin/env python3
"""Submit ChessInt public URLs to IndexNow (Bing, Yandex, and partners).

Stdlib only. The key is the single 32-hex `frontend/public/<key>.txt` file,
whose body is the key itself. Served at https://chessmaster.cyou/<key>.txt.

Usage:
  python3 tools/seo/indexnow.py --dry-run          # count + first 5 URLs, no POST
  python3 tools/seo/indexnow.py                    # submit every sitemap URL
  python3 tools/seo/indexnow.py --urls URL [URL..] # submit just these
"""
import argparse
import glob
import json
import os
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

HOST = "chessmaster.cyou"
SITE = f"https://{HOST}"
SITEMAP_URL = f"{SITE}/sitemap.xml"
ENDPOINT = "https://api.indexnow.org/indexnow"
CHUNK_SIZE = 10000
KEY_RE = re.compile(r"^[0-9a-f]{32}$")
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUBLIC_DIR = os.path.join(REPO, "frontend", "public")


def find_key(public_dir=PUBLIC_DIR):
    """Return the IndexNow key: the one `<32-hex>.txt` whose body equals its name."""
    hits = []
    for path in glob.glob(os.path.join(public_dir, "*.txt")):
        name = os.path.basename(path)[: -len(".txt")]
        if not KEY_RE.match(name):
            continue
        with open(path, encoding="utf-8") as fh:
            if fh.read().strip() == name:
                hits.append(name)
    if len(hits) != 1:
        raise SystemExit(f"expected exactly one IndexNow key file in {public_dir}, found {len(hits)}")
    return hits[0]


def parse_sitemap(xml_bytes):
    """Extract every <loc> text from a sitemap (namespace-agnostic), in order, deduped."""
    root = ET.fromstring(xml_bytes)
    seen, urls = set(), []
    for el in root.iter():
        if el.tag.rsplit("}", 1)[-1] == "loc" and el.text:
            url = el.text.strip()
            if url and url not in seen:
                seen.add(url)
                urls.append(url)
    return urls


def chunked(urls, size=CHUNK_SIZE):
    """Split a URL list into consecutive chunks of at most `size`."""
    return [urls[i : i + size] for i in range(0, len(urls), size)]


def build_payload(urls, key):
    return {
        "host": HOST,
        "key": key,
        "keyLocation": f"{SITE}/{key}.txt",
        "urlList": list(urls),
    }


def fetch_sitemap_urls():
    req = urllib.request.Request(SITEMAP_URL, headers={"User-Agent": "chessint-indexnow/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return parse_sitemap(resp.read())


def submit(payload):
    """POST one payload. Returns the HTTP status code (200/202 = accepted)."""
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=data,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status
    except urllib.error.HTTPError as err:
        return err.code


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="print count and first 5 URLs; no POST")
    parser.add_argument("--urls", nargs="+", metavar="URL", help="submit just these URLs")
    args = parser.parse_args(argv)

    key = find_key()
    if args.urls:
        bad = [u for u in args.urls if not u.startswith(SITE + "/") and u != SITE]
        if bad:
            parser.error(f"URLs must be on {SITE}: {bad}")
        urls = list(dict.fromkeys(args.urls))
    else:
        urls = fetch_sitemap_urls()

    if not urls:
        print("no URLs to submit")
        return 1

    if args.dry_run:
        print(f"dry run: {len(urls)} URL(s), key file {key}.txt, endpoint {ENDPOINT}")
        for url in urls[:5]:
            print(f"  {url}")
        return 0

    ok = True
    for i, chunk in enumerate(chunked(urls), start=1):
        status = submit(build_payload(chunk, key))
        accepted = status in (200, 202)
        ok = ok and accepted
        print(f"chunk {i}: {len(chunk)} URL(s) -> HTTP {status} {'ok' if accepted else 'FAILED'}")
    return 0 if ok else 2


if __name__ == "__main__":
    sys.exit(main())
