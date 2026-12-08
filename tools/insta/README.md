# tools/insta

Standalone pipeline for the ChessInt Instagram carousels. Not part of the frontend build.

```
npm --prefix tools/insta install
# from tools/insta/ (paths are relative to it):
tsx src/pick.ts   --in <export.json> --out out/candidates.json [--limit 40] [--motif-cap 2]
tsx src/verify.ts --in out/candidates.json --out out/verified.json [--depth 22]   # needs /opt/homebrew/bin/stockfish (or $STOCKFISH)
tsx src/launch.ts [--in out/verified.json] [--export <export.json>]   # launch carousels 1,3,5,7,8 + out/launch-plan.json
tsx src/render.ts --spec <post-spec.json>       # {slug, slides:[{type: hook|board|text|bars|wdl|cta, fen,flip,arrows,highlights,title,body,tag,bars,wdl,mark}], caption, alt}
```

Output (`slide-N.png` 1080x1350, `caption.txt`, `alt.txt`, `spec.json`, `contact.png`) goes under `out/`, which is gitignored along with
all export data. Never commit exports, `out/`, usernames or emails.

verify.ts runs one Stockfish process (Threads=1, Hash=64) and quits at the end; ~5s per candidate at depth 22.

## Licences
- Pieces: Cburnett via Wikimedia Commons, BSD-3-Clause (`assets/pieces/cburnett/NOTICE.md`).
- Font: Inter, SIL OFL 1.1 (`assets/fonts/OFL.txt`). WOFF, latin subset, from @fontsource/inter.
