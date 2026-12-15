# Deploying 2026 in code

One Docker image runs two processes on one SQLite volume:

- `web`: `node build/index.js`, the SvelteKit server on port 3000
- `worker`: `node scripts/worker.ts`, clones repos, builds decks, runs the pre-release sweep and sends release notifications

## 1. Create the GitHub App

GitHub, Settings, Developer settings, GitHub Apps, New GitHub App.

| Setting | Value |
|---|---|
| Homepage URL | `ORIGIN` |
| Callback URL | `ORIGIN/auth/github/callback` |
| Expire user authorization tokens | on |
| Request user authorization (OAuth) during installation | on |
| Webhook URL | `ORIGIN/webhooks/github` |
| Webhook secret | a long random string, also `GITHUB_WEBHOOK_SECRET` |
| Repository permissions | Contents: Read-only, Metadata: Read-only |
| Account permissions | Email addresses: Read-only |
| Subscribe to events | Installation, Installation repositories (shown as "Installation target" and "Repository" on some forms, pick the installation events) |
| Where can this app be installed | Any account |

No write permission of any kind. No private key is needed, because every call uses the user's access token, which only covers repos where that user installed the app.

From the app page copy:

- Client ID into `GITHUB_CLIENT_ID`
- a new client secret into `GITHUB_CLIENT_SECRET`
- the app's URL slug (`github.com/apps/<slug>`) into `GITHUB_APP_SLUG`

## 2. Secrets and keys

```sh
cp .env.example .env

# TOKEN_ENC_KEY, 32 random bytes
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# VAPID keys for web push
npx web-push generate-vapid-keys
```

Put the VAPID public key in both `VAPID_PUBLIC_KEY` and `PUBLIC_VAPID_PUBLIC_KEY`. Set `VAPID_SUBJECT` to `mailto:` plus a contact address.

Changing `TOKEN_ENC_KEY` later makes every stored token unreadable and every user has to reconnect.

## 3. Email (Resend)

1. Add and verify the sending domain in Resend (SPF, DKIM and the return path records it lists).
2. Create an API key with send access into `RESEND_API_KEY`.
3. `EMAIL_FROM`, for example `2026 in code <hello@your-domain>`, on the verified domain.

Email and push are optional. With their variables empty those channels are skipped.

## 4. Admin preview

`ADMIN_GITHUB_IDS` is a comma list of numeric GitHub user ids (`https://api.github.com/users/<login>` shows `id`). Those accounts can open `/deck` and their own `/u/<login>` before release. Nothing in the client bundle refers to this, and `bun run build` fails if it ever does.

## 5. Run

### On Coolify

1. New Resource, Public Repository (or GitHub App for private repos), `https://github.com/halp1/year-in-code`, branch `main`.
2. Build Pack: **Docker Compose**, compose file `/docker-compose.yml`. Not Dockerfile, which would run the web server without the worker.
3. On the `web` service set the domain, e.g. `https://yic.example.com:3000` (the `:3000` tells Coolify the container port). Leave `worker` without a domain. Behind Cloudflare with SSL mode "Flexible", use `http://` here instead: Cloudflare reaches the origin over plain HTTP, Coolify's proxy redirects that to HTTPS, and the browser loops with "too many redirects". `ORIGIN` stays `https://`.
4. Fill the environment variables Coolify lists from the compose file. `ORIGIN` must equal the domain exactly, `https://` and no trailing slash. `PUBLIC_VAPID_PUBLIC_KEY` is filled from `VAPID_PUBLIC_KEY`.
5. Deploy. Both services share the `data` volume. Migrations run on first boot. `web` is healthy while `/healthz` answers, `worker` while its job loop keeps running.
6. Point the GitHub App's callback URL at `ORIGIN/auth/github/callback` and its webhook URL at `ORIGIN/webhooks/github`.

The ARM build works too, `@resvg/resvg-js` ships Linux x64 and arm64 binaries.

### Anywhere else

```sh
docker compose up -d --build    # docker-compose.override.yml publishes :3000
docker compose logs -f worker
```

`ORIGIN` must be the exact public URL (scheme and host, no trailing slash). Form actions and links depend on it. Put a TLS proxy in front of port 3000.

Admin tasks run inside the worker container (on Coolify, use its Terminal tab on `worker`):

```sh
docker compose exec worker node scripts/admin.ts list
docker compose exec worker node scripts/admin.ts resync <login>
docker compose exec worker node scripts/admin.ts jobs <login>
```

## 6. Release timeline

- Before `RELEASE_AT - SWEEP_HOURS` (default 24 h): decks build when people connect or change repos.
- During the sweep window the worker re-syncs every connected user whose deck predates the window.
- At `RELEASE_AT` the landing page countdown flips on its own, and the worker sends one email and one push per opted-in user. A `release_sends` row per user and channel makes this safe to restart.

## 7. Backups

Everything lives in the `data` volume (`/app/data/in-code.db` plus `-wal` and `-shm`). Take a consistent copy with SQLite's online backup:

```sh
docker compose exec web node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/app/data/in-code.db').exec(\"VACUUM INTO '/app/data/backup.db'\")"
docker compose cp web:/app/data/backup.db ./backup-$(date +%F).db
```

Keep the volume on local disk. WAL mode is unsafe on network filesystems.

## 8. Local development

```sh
bun install
bun run dev                       # web on :5173
node scripts/worker.ts            # worker

# Without a real GitHub App
node scripts/fake-github.ts --port=4010
# then start dev and the worker with
#   GITHUB_API_BASE=http://127.0.0.1:4010 GITHUB_GIT_BASE=<printed path>
# and CLOCK_OVERRIDE=2026-12-02T16:59:30Z to watch the release flip

# Load an existing data.json as a deck and print a session cookie
node scripts/seed-dev.ts
```

`bun run verify` runs the type check, tests, build with bundle scan, and an HTTP smoke test against the built server.
