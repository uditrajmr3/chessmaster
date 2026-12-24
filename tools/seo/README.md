# SEO tools

## IndexNow (`indexnow.py`)

Pings IndexNow (Bing, Yandex and partners) with ChessInt's public URLs. Bing feeds
ChatGPT search, so this is how new and changed pages get picked up there.

- Key: the single 32-hex file `frontend/public/<key>.txt` (body = key). Served at
  `https://chessmaster.cyou/<key>.txt`. Not behind the proxy matcher, so it is served as-is.
- Source of URLs: `https://chessmaster.cyou/sitemap.xml`.

```
python3 tools/seo/indexnow.py --dry-run            # count + first 5 URLs, no POST
python3 tools/seo/indexnow.py                      # submit all sitemap URLs
python3 tools/seo/indexnow.py --urls https://chessmaster.cyou/game-review
python3 -m unittest tools/seo/test_indexnow.py
```

HTTP 200 or 202 means accepted. Run it after every prod deploy that adds or changes
public pages. Deploying alone does not notify search engines.
