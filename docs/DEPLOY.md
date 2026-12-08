# Deploying ChessInt (Oracle VM)

ChessInt runs on a single Oracle Cloud Ubuntu VM. Host **nginx** terminates TLS and proxies to three `docker compose` containers (`docker-compose.prod.yml`):

- **db** (`postgres:18`) - internal only, volume `chessmaster_pg_prod`.
- **api** (FastAPI) - published on `127.0.0.1:8100` (container port 8000). nginx sends `/api/` here. Alembic migrations run on container start.
- **web** (Next.js standalone) - published on `127.0.0.1:3100` (container port 3000). nginx sends `/` here.

There is no CI/CD: deploys are manual, nothing auto-deploys on push. The VM is shared with another project, so watch RAM during builds.

## Access & layout

- SSH alias: `ssh oracle` (configured in the operator's `~/.ssh/config`).
- App dir: `/opt/chessmaster/app` (a git clone of `master`).
- Secrets: only in `/opt/chessmaster/app/.env` on the VM (mode 600). Never commit; the repo is public.
- nginx site: `/etc/nginx/sites-available/chessmaster`, shared snippet `/etc/nginx/snippets/chessmaster-common.conf` (also serves the static `/ig-media/` path used for Instagram publishing).
- TLS: certbot (Let's Encrypt), renewed by certbot's timer.

## Deploy steps

```bash
# 0. From the dev machine
git push origin master
ssh oracle
cd /opt/chessmaster/app

# 1. DB backup first
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > ~/predeploy-db-$(date +%Y%m%d-%H%M).sql.gz

# 2. Pull
git pull --ff-only

# 3. Rebuild + restart (optionally just `web` or `api`)
docker compose -f docker-compose.prod.yml up -d --build

# 4. Smoke
docker compose -f docker-compose.prod.yml ps
curl -s https://chessmaster.cyou/api/health   # {"status":"ok"}
curl -sI https://chessmaster.cyou/ | head -1  # 200
```

Any change to a `NEXT_PUBLIC_*` value needs `--build`, not just a restart (see below).

### One-time migration note (legacy override)

The loopback ports (`127.0.0.1:8100` / `127.0.0.1:3100`) are now in `docker-compose.prod.yml` itself. The old untracked `docker-compose.oracle.yml` on the VM still references a removed `caddy` service and will make compose error. On the first deploy of this change, delete or empty that file (`rm /opt/chessmaster/app/docker-compose.oracle.yml`) and stop using `-f docker-compose.oracle.yml`. If an orphaned caddy container or its volumes exist, `docker compose ... up -d --remove-orphans` cleans them.

## Environment & secrets

Root `.env` on the VM feeds `api` and `web` via `env_file: .env`, and compose reads it for interpolation.

| Group | Keys |
|-------|------|
| Backend/runtime | `DATABASE_URL`, `SECRET_KEY`, `ENCRYPTION_KEY`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_TEMPLATE_ID`, `FRONTEND_URL`, `CORS_ORIGINS`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, payment and alert keys |
| Compose/infra | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` |
| Frontend build args | `BACKEND_URL` (default `http://api:8000`), `NEXT_PUBLIC_API_URL` (default `/api`), `NEXT_PUBLIC_GA_ID` |

Production values: `FRONTEND_URL=https://chessmaster.cyou`, `CORS_ORIGINS=["https://chessmaster.cyou"]`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=lax`. `backend/.env.example` documents the backend subset for local dev. Generate a key with `python3 -c "import secrets; print(secrets.token_hex(32))"`.

> **Most important gotcha.** `NEXT_PUBLIC_*` vars are inlined by Next.js at **build time**. They must be `ARG`s in `frontend/Dockerfile` and compose `build.args` (already wired). If wrong, the client bundle falls back to `http://localhost:8000/api` and login shows "Something went wrong" for every user while the backend is healthy. Verify after deploy that no served chunk contains `localhost:8000`.

## Migrations

Run automatically on `api` start (`alembic upgrade head`, idempotent). Manually:

```bash
docker compose -f docker-compose.prod.yml exec api alembic upgrade head
```

## Ops commands

Run from `/opt/chessmaster/app`.

```bash
docker compose -f docker-compose.prod.yml logs -f api      # or web, db
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml restart api
docker compose -f docker-compose.prod.yml exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
sudo nginx -t && sudo systemctl reload nginx                # after editing nginx config
docker image prune -f                                       # reclaim disk after --build
```

## Smoke test

See [`docs/SMOKE_TEST.md`](./SMOKE_TEST.md). Confirm in-browser analysis works (click "Analyze Games"): the Stockfish WASM worker is the piece most sensitive to build and proxy config.

## Notes & known limitations

- `postgres:18` needs the volume mounted at `/var/lib/postgresql`, NOT `/var/lib/postgresql/data`.
- Lockfile drift only reproduces in the deploy image: `npm ci` under `node:22-alpine` (npm 10.9.8) fails on missing nested entries that npm 11+ auto-heals locally. Test `frontend/package-lock.json` changes in the deploy image. Repair with `npm install --package-lock-only`, never a from-scratch regeneration.
- Single instance only: sync/analysis/report progress status is held in process memory, so `api` must stay at one replica.

## Troubleshooting

- **Login "works" but immediately logged out** -> cookie not sticking. Confirm `COOKIE_SECURE=true` and that the browser is on the `chessmaster.cyou` origin.
- **Login shows "Something went wrong"** -> HTTP 500 = hash drift, 502 = api cold start or down, otherwise the `NEXT_PUBLIC` build-arg bug above.
- **Analysis button does nothing / worker load error** -> Stockfish files missing. The frontend build runs `npm run fetch-stockfish`; confirm `/stockfish/stockfish-18-lite-single.js` and `.wasm` are served. See `frontend/public/stockfish/README.md`.
- **`alembic upgrade head` fails on api start** -> check `DATABASE_URL` in `.env` and that `db` is healthy.
- **502 from nginx** -> `docker compose ... ps`; confirm api/web listen on `127.0.0.1:8100` / `127.0.0.1:3100`.
- **Cert problems** -> `sudo certbot certificates`, `sudo certbot renew --dry-run`.
