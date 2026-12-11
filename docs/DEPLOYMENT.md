# Deploying CodeConnects

The app is built to run on **one origin**: the React build, the API and the
uploaded images all live under the same public URL. That keeps the auth cookies
(`SameSite=Lax`) and the realtime connection working with no CORS or cookie
juggling.

The database is the only piece that moves out of the stack. This guide uses
**TiDB Cloud Starter** (MySQL-compatible, free tier, no credit card), but any
MySQL-compatible host works — see [Other providers](#other-providers).

There are two packaging options, both from the same code:

| Option | Shape | Use when |
|---|---|---|
| **A. Single container** | Express serves the Vite build + `/api` + `/socket.io` + `/uploads` | Render / Koyeb / Fly / any PaaS, fastest to get online |
| **B. Docker Compose** | nginx (static + proxy) + Express container | You have a VPS and want a named volume for uploads |

```
Single container (option A)              Two containers (option B)
Browser ──HTTPS──► Express :5000          Browser ──HTTPS──► nginx :443
   ├── /            → client/dist            ├── /            → client/dist
   ├── /api         → API                    ├── /api         → Express :5000
   ├── /uploads     → uploads/               └── /socket.io   → Express :5000
   └── /socket.io   → Socket.IO
                        │
                        └──TLS──► TiDB Cloud :4000
```

---

## 1. Create the database

1. Sign in at <https://tidbcloud.com> (GitHub/Google login works).
2. **Create Cluster → Starter → MySQL compatible**, and pick the region closest
   to your users. Keep the monthly spending limit at `0` for a free instance.
3. Open the cluster's **Connect** panel (top-right) and copy:
   - host — the gateway host shown there, e.g.
     `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`
   - port — `4000`
   - user — `<instance-prefix>.root` (copy it exactly; a bare `root` fails)
   - password — click **Generate Password** and save it now; it is not shown again
   - database — `test` unless you create your own (this guide uses
     `codeconnects`)
4. If the instance has a firewall / IP allowlist, add the IP your API will
   connect from (your server's egress IP). `0.0.0.0/0` is fine for a demo but
   exposes the database to the internet.
5. Optionally download the **CA certificate** from the same panel.

Starter limits worth knowing before you rely on it:

| Limit | Value |
|---|---|
| Row storage | 5 GiB per instance |
| Request units | 50 million per month |
| Concurrent connections | 400 |
| Connection lifetime | ~30 minutes (the pool recycles sockets automatically) |
| Idle behaviour | scales to zero, cold start of a few seconds |
| Over quota | new connections are refused until the month resets |

TiDB speaks the MySQL protocol but is not MySQL itself, so a handful of
MySQL-only features differ. Everything this schema uses (`AUTO_INCREMENT`,
`InnoDB`, foreign keys, `CHECK`, `ON UPDATE CURRENT_TIMESTAMP`, `utf8mb4`,
triggers-free application logic) is supported. Descending index syntax is
accepted but ignored — the feed index is still created, just ascending.

---

## 2. Load the schema

`database/schema.sql` and `database/seed.sql` start with `CREATE DATABASE` /
`USE`, which a managed instance will not let you run. Generate import-ready
copies instead of editing the originals:

```bash
npm run db:export-tidb
# ✔ database/tidb/schema.sql
# ✔ database/tidb/seed.sql
```

Then either paste each file into the **SQL editor** in the TiDB console with the
`codeconnects` database selected, or use the MySQL 8 client. To create the
database first, run this once in the SQL editor (the default `test` works too —
then keep `DB_NAME=test`):

```sql
CREATE DATABASE IF NOT EXISTS codeconnects;
```

```bash
mysql -h <host> -P 4000 -u '<prefix>.root' -p \
  --ssl-mode=VERIFY_IDENTITY -D codeconnects < database/tidb/schema.sql

mysql -h <host> -P 4000 -u '<prefix>.root' -p \
  --ssl-mode=VERIFY_IDENTITY -D codeconnects < database/tidb/seed.sql
```

Notes:

- The seed is optional — skip it if the deployment should start empty.
- Core tables are created without `IF NOT EXISTS`, so re-running the schema on a
  populated database fails. Use a fresh database when you need to start over.
- The generated files are git-ignored; regenerate them after schema changes.

---

## 3. Configure environment variables

Create `.env` next to `docker-compose.prod.yml` (use `.env.example` as the
template). Minimum for a production deployment:

```bash
DB_HOST=<gateway host from the Connect dialog>
DB_PORT=4000
DB_USER=<prefix>.root
DB_PASSWORD=<password>
DB_NAME=codeconnects
DB_SSL=true

JWT_SECRET=<output of: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
CORS_ORIGIN=https://your-domain.com
NODE_ENV=production
```

`CORS_ORIGIN` must match the URL users visit exactly (scheme + host, no
trailing slash). It drives both CORS and the Socket.IO handshake.

Optional pool tuning (defaults are fine):

| Variable | Default | Purpose |
|---|---|---|
| `DB_CONNECTION_LIMIT` | `10` | Max pooled connections |
| `DB_MAX_IDLE` | `2` | Sockets kept warm |
| `DB_IDLE_TIMEOUT_MS` | `60000` | Close sockets idle longer than this |
| `DB_MAX_LIFETIME_MS` | `300000` | Recycle before TiDB's ~30 min cutoff (`0` disables) |
| `DB_CONNECT_TIMEOUT_MS` | `10000` | Per-attempt connect timeout |
| `DB_CONNECT_RETRIES` | `10` | Startup retries (3 s apart) for cold starts |

---

## 4. Option A — one container on a PaaS (Render, free)

The repo ships a root `Dockerfile` that builds the SPA and runs it from the API
process: one service, one URL, no nginx. `render.yaml` makes it a one-click
blueprint.

1. Push the repo to GitHub.
2. In Render: **New → Blueprint**, pick the repo (it reads `render.yaml`).
3. Fill the prompted secrets — `DB_HOST`, `DB_USER`, `DB_PASSWORD` — with the
   values from step 3. `JWT_SECRET` is generated for you.
4. **Apply**. First build takes ~3-5 minutes; the URL is
   `https://<name>.onrender.com`.

`CORS_ORIGIN` can stay empty: requests whose `Origin` matches the `Host` they
arrive on are allowed automatically, so the platform domain and any custom
domain you attach both work.

Any other Docker host works the same way:

```bash
docker build -t codeconnects .
docker run -d --name codeconnects -p 8080:5000 --env-file .env codeconnects
```

Free-plan caveats:

| Caveat | Effect | Fix |
|---|---|---|
| Idle sleep (~15 min) | first request after a pause takes ~30-60 s | paid plan, or a cron ping on `/api/health` |
| No persistent disk | uploaded images are lost on redeploy/restart | attach a disk (paid) or use S3/Cloudinary |
| Ephemeral `JWT_SECRET` is fine | sessions die when Render regenerates it | set a fixed value instead of `generateValue` |

`SERVE_CLIENT=true` (already set in `render.yaml` and the root `Dockerfile`) is
what makes Express serve `client/dist` and fall back to `index.html` for
client-side routes.

---

## 5. Option B — Docker Compose on a server

Requirements: a Linux host with Docker, a domain pointing at it, and ports 80/443
open.

```bash
git clone <your-repo> codeconnects && cd codeconnects
cp .env.example .env        # fill in the values from step 3
npm run db:export-tidb      # then import into TiDB (step 2)

docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f server
```

The stack builds two containers:

- `server` — Express + Socket.IO, uploads on the `uploads_data` volume
- `client` — nginx serving the React build and proxying `/api`, `/uploads`, `/socket.io`

The database is **not** in this stack — it comes from `.env`.

### HTTPS

Secure cookies require HTTPS. The repo includes a `Caddyfile`; Caddy obtains and
renews the certificate automatically.

1. Point the domain's A record at the server IP.
2. In `.env`, keep the containers off the public internet:
   ```bash
   HTTP_BIND=127.0.0.1
   HTTP_PORT=8080
   CORS_ORIGIN=https://your-domain.com
   ```
3. Start the stack, then Caddy:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   DOMAIN=your-domain.com caddy run --config Caddyfile
   ```

If you terminate TLS with nginx instead, keep the same `/api` and `/socket.io`
proxy rules found in `client/nginx.conf` (including the `Upgrade`/`Connection`
headers).

### Updating

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

Uploaded files live in the named volume and survive rebuilds. `docker compose
-f docker-compose.prod.yml down` keeps them; `down -v` deletes them.

---

## 6. Option C — split hosting

Only choose this if you cannot run a single long-lived container. Two things
must change when the SPA and API are on different origins:

1. **Cookies become cross-site.** Set `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`,
   and serve both sites over HTTPS.
2. **The SPA needs absolute URLs.** Set these at build time:
   `VITE_API_URL=https://api.example.com/api` and
   `VITE_SOCKET_URL=https://api.example.com`.

**API host:** Render, Railway, Fly.io, or any VPS. Use a persistent web service
(not serverless functions — Socket.IO needs long-lived connections). Build with
`npm ci --omit=dev`, start with `npm start`, and set all server variables from
step 3 plus `CORS_ORIGIN=https://your-site.com` and
`CROSS_ORIGIN_RESOURCES=true` (so `/uploads` images load cross-site). If your
host adds a CDN in front, raise `TRUST_PROXY` accordingly.

**Static host:** Vercel, Netlify, or Cloudflare Pages — build `client` with
`npm run build`, publish `client/dist`, and set the two `VITE_*` values above.

**Uploads:** Render/Railway container disks are ephemeral, so images vanish on
redeploy. Attach a persistent disk/volume, or replace local storage with S3 or
Cloudinary before relying on uploads.

---

## 7. Verify the deployment

```bash
# 1. API is up and can reach the database (the server exits on startup if not)
curl -s https://your-domain.com/api/health

# 2. Auth cookies are set with the right flags
curl -i -X POST https://your-domain.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alex@codeconnects.dev","password":"Password123!"}'
# expect: Set-Cookie: cc_access=...; HttpOnly; Secure; SameSite=Lax (or None)

# 3. Realtime works: open the site in two browsers, log in as two users
#    and follow each other — the bell should update without a refresh.
```

Then check the server log for `✅ Database connected: <host>:4000/<db> (TLS)`.
Restart the API once and confirm it reconnects cleanly — that exercises the
pool's connection recycling.

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `ER_ACCESS_DENIED_ERROR` on TiDB | username missing the instance prefix | copy the full `<prefix>.root` from the Connect dialog |
| `ETIMEDOUT` / `ECONNREFUSED` | wrong port, or your IP is not allowed | TiDB uses `4000`; add the connecting IP to the instance firewall rules |
| `HANDSHAKE_SSL_ERROR` | TLS not enabled | set `DB_SSL=true` |
| `/api/health` returns JSON but `/` is 404 | SPA build missing or `SERVE_CLIENT=false` | build `client` first; on a PaaS set `SERVE_CLIENT=true` (automatic when `NODE_ENV=production`) |
| Client-side route (e.g. `/feed`) 404s on refresh | no SPA fallback in front of the static files | use the root `Dockerfile`, or keep `try_files $uri $uri/ /index.html` in nginx |
| `Route not found.` JSON on a page URL | request was handled by the API 404 | the path starts with `/api` — check the client build's `VITE_API_URL` |
| `PROTOCOL_CONNECTION_LOST` after ~30 min | pooled socket outlived the provider limit | lower `DB_MAX_LIFETIME_MS` (e.g. `60000`) |
| Login works but the session drops on refresh | cookies blocked cross-site | `COOKIE_SAMESITE=none` + `COOKIE_SECURE=true` + HTTPS |
| Socket.IO `400` / immediate disconnect handshake error | origin mismatch | align `CORS_ORIGIN` and `VITE_SOCKET_URL`, both without trailing slash |
| Uploaded images 404 after redeploy | ephemeral filesystem | attach a volume or move to object storage |
| `Cannot add or update a child row` on import | seed run before schema, or on a half-imported DB | use a fresh database and re-import in order |
| New connections refused mid-month | Starter free quota exhausted | raise the spending limit or wait for the monthly reset |

---

## Other providers

Any MySQL-compatible host works by changing the `DB_*` variables only:

| Provider | Notes |
|---|---|
| Railway MySQL | sleeps when idle; add a TCP proxy for external access |
| Azure Database for MySQL | 12-month free B1ms tier; needs `DB_SSL=true` |
| AWS RDS / Cloud SQL | credit/trial based; enable TLS |
| Self-hosted MySQL | `DB_SSL=false`, port 3306 — the default local setup |

If a provider requires a CA bundle, set `DB_SSL_CA` to its path; for Docker,
mount it (`./certs:/app/certs:ro`) and use `DB_SSL_CA=./certs/<file>.pem`.

Switching database engines (PostgreSQL, SQLite, MongoDB) is **not** a config
change — the schema and queries are MySQL-specific.
