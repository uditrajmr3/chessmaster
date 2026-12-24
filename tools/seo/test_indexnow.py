import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import indexnow  # noqa: E402

KEY = "0123456789abcdef0123456789abcdef"

SITEMAP = b"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://chessmaster.cyou/</loc></url>
  <url><loc>https://chessmaster.cyou/game-review</loc></url>
  <url><loc>https://chessmaster.cyou/game-review</loc></url>
</urlset>
"""


class ParseSitemapTests(unittest.TestCase):
    def test_extracts_locs_in_order_deduped(self):
        self.assertEqual(
            indexnow.parse_sitemap(SITEMAP),
            ["https://chessmaster.cyou/", "https://chessmaster.cyou/game-review"],
        )

    def test_ignores_non_loc_elements(self):
        xml = b"<urlset><url><lastmod>x</lastmod></url></urlset>"
        self.assertEqual(indexnow.parse_sitemap(xml), [])


class ChunkTests(unittest.TestCase):
    def test_chunks_at_size(self):
        urls = [str(i) for i in range(7)]
        self.assertEqual(indexnow.chunked(urls, 3), [["0", "1", "2"], ["3", "4", "5"], ["6"]])

    def test_empty(self):
        self.assertEqual(indexnow.chunked([], 3), [])

    def test_default_size_is_10000(self):
        urls = [f"https://chessmaster.cyou/{i}" for i in range(10001)]
        sizes = [len(c) for c in indexnow.chunked(urls)]
        self.assertEqual(sizes, [10000, 1])


class PayloadTests(unittest.TestCase):
    def test_payload_shape(self):
        p = indexnow.build_payload(["https://chessmaster.cyou/a"], KEY)
        self.assertEqual(p["host"], "chessmaster.cyou")
        self.assertEqual(p["key"], KEY)
        self.assertEqual(p["keyLocation"], f"https://chessmaster.cyou/{KEY}.txt")
        self.assertEqual(p["urlList"], ["https://chessmaster.cyou/a"])


class FindKeyTests(unittest.TestCase):
    def _dir_with(self, files):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        for name, body in files.items():
            with open(os.path.join(d.name, name), "w", encoding="utf-8") as fh:
                fh.write(body)
        return d.name

    def test_finds_single_matching_key(self):
        d = self._dir_with({f"{KEY}.txt": KEY, "robots.txt": "User-agent: *"})
        self.assertEqual(indexnow.find_key(d), KEY)

    def test_rejects_when_body_differs(self):
        d = self._dir_with({f"{KEY}.txt": "something else"})
        with self.assertRaises(SystemExit):
            indexnow.find_key(d)

    def test_rejects_when_no_key(self):
        d = self._dir_with({"robots.txt": "x"})
        with self.assertRaises(SystemExit):
            indexnow.find_key(d)


if __name__ == "__main__":
    unittest.main()
