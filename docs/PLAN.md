# Plan: "2026 in code" as a public web app

## Goal

Turn the one-off Wrapped page (/Users/halp/work/general/thanksgiving/wrapped/index.html, data from /Users/halp/work/general/thanksgiving/wrapped/collect.py) into a SvelteKit + SQLite app in Docker.

- Anyone can connect GitHub through a read-only GitHub App and pick their repos. Their deck is computed in the background.
- Decks unlock for everyone at **Dec 15, 2026, 12:00 PM ET (`2026-12-15T17:00:00Z`)**. People can connect before or after that moment.
- Extras: an opt-in public share link with a preview image, email at release, web push at release, an admin early preview that normal users cannot detect in any way.

## Success criteria

1. A new user connects, picks repos on GitHub and sees sync progress. A deck matching the current design is ready within minutes. Before release they see a countdown and never their numbers.
2. At release, the countdown flips without a manual reload. Every opted-in user gets exactly one email and one push per device.
3. Allowlisted admins see their full deck and share page before release. No route, string, flag, header or payload difference exposes that the feature exists.
4. Public share pages never contain private repo names, private commit messages, file paths from private repos or email addresses.
5. With Josh's account, the deck reproduces the current page's numbers within normal differences (installed repos only).
6. `docker compose up` runs web + worker on one SQLite volume. All tests pass and the client bundle scan is clean.

## Decisions already made

- Repo: `~/code/in-code`, local only, never pushed. Conventional commits.
- Stack: SvelteKit 2 + Svelte 5 runes + adapter-node. Bun to install and build, Node 26 at runtime. `node:sqlite` with WAL. vitest. Plain scoped CSS (no Tailwind).
- Collection: bare shallow clone of each repo, then the same `git log --numstat` analysis that collect.py does, ported to TypeScript.
- Fonts: self-hosted OFL. Archivo variable (wdth 62, wght 800) for display, Archivo normal width for body, JetBrains Mono for mono, static Archivo ExtraCondensed ExtraBold TTF for the OG renderer.

## GitHub App

- Repository permissions: Contents read, Metadata read. Account permission: Email addresses read. No write permissions.
- "Request user authorization (OAuth) during installation" on. Expiring user tokens on (8 h access, 6 month refresh).
- Callback URL: `ORIGIN/auth/github/callback`.
- Webhook: `ORIGIN/webhooks/github` with a secret. Events: `installation`, `installation_repositories` (`github_app_authorization` arrives automatically).
- No app private key: everything uses the user access token.

## Configuration

`src/lib/server/config.ts` (already built). Only `PUBLIC_VAPID_PUBLIC_KEY` and the release time reach the client. Test-only overrides (`CLOCK_OVERRIDE`, `GITHUB_API_BASE`, `GITHUB_GIT_BASE`) are rejected at boot in production.

## Data model

`migrations/0001_init.sql` (already built). Read it.

## Subsystems

### 1. Collector (`src/lib/server/collect/`, `src/lib/server/github/`, `scripts/worker.ts`)

GitHub API (`github/api.ts`, already built): token refresh within 5 min of expiry, refresh failure sets `needs_reauth`. Calls `GET /user`, `GET /user/emails` (verified only), `GET /user/installations`, `GET /user/installations/{id}/repositories` (paginated). Keep repos where `pushed_at >= DECK_YEAR-01-01`. Sort by `pushed_at` and cap at `MAX_REPOS`.

Clone (`collect/git.ts`), per repo:

    git clone --bare --no-tags --shallow-since=<YEAR-1>-12-31 <url> <tmp>

- Plain bare shallow clone of all branches, no partial-clone filter, because numstat needs full trees.
- The token goes in through `GIT_CONFIG_COUNT`/`http.extraHeader` env, never in argv or the URL.
- `GIT_TERMINAL_PROMPT=0`, `protocol.file.allow=never` (file allowed only in test mode), `core.hooksPath=/dev/null`, no submodules.
- Clone timeout 10 min and log timeout 5 min. Skip repos above `MAX_REPO_KB` (API `size`) and record the reason.
- `rm` the temp dir in `finally`, under a checked `WORK_DIR` prefix. On boot the worker wipes `WORK_DIR` after the same prefix check.

Parse and aggregate (`collect/parse.ts`, `classify.ts`, `aggregate.ts`): pure functions ported from collect.py. numstat parsing with rename braces. `LANG`, `CODE_LANGS`, `GENERATED`, `CONVENTIONAL`, `FEELINGS`, lockfiles. Dedupe: global by SHA across forks, then per repo by (author time, subject) for rebased duplicates. Streak, busiest day, eras, hours and weekdays (author wall clock), late night, reverts, top files, first and last commit, repos born this year. `funniest` becomes the FEELINGS match with the most hits, ties going to the latest, null with no matches.

Identity (`collect/identity.ts`): a commit is the user's when the author email is one of their verified GitHub emails, `ID+login@users.noreply.github.com` or `login@users.noreply.github.com`, or an extra identity they confirmed in settings. Also record candidate identities (author name equals login or profile name, case-insensitive, at least 5 commits) for settings to offer. Name-only matches never count automatically.

Output contract: `src/lib/deck/types.ts` (already built). Raw commits are never stored.

Queue (`jobs/queue.ts`, already built) and worker (`scripts/worker.ts`): atomic claims, heartbeat every 30 s, stale after 2 min (running jobs are released when the worker boots), 3 attempts, backoff 1, 5, 30 min. `progress` JSON holds `{repos_total, repos_done, current}`. The worker loop also runs the release sweep and the release notifier. Priorities: initial and webhook 0, refresh 1, sweep 2.

Sweep: from `RELEASE_AT - SWEEP_HOURS` until release, enqueue a sweep job for every connected user whose deck is older than the window start. After release, user refresh is limited to once per 6 h.

### 2. Access, release gate and admin invisibility (built: `src/lib/server/access.ts`, `clock.ts`)

| Viewer | Before release | After release |
|---|---|---|
| Signed out on `/deck` | 303 to `/` | 303 to `/` |
| Normal user on `/deck` | 303 to `/` | deck (or progress or empty state) |
| Admin on `/deck` | deck | deck |
| Anyone on `/u/[login]` | 404 | deck if share is on, else 404 |
| Admin owner on own `/u/[login]` | redacted deck | same as everyone |

- No admin route, component, endpoint or client string exists. Admin status is evaluated only inside server `load` functions via `gate()` and never returned to the client.
- Responses for a non-admin pre-release are identical whether or not admins exist.
- Admin tasks are CLI scripts (`scripts/admin.ts`).
- `scripts/check-client-bundle.ts` fails if `build/client` contains `admin`, `ADMIN`, `preview`, the env var names or any allowlisted id.

### 3. Web app (`src/routes/`)

- `/`: landing styled as a deck card (`@@ -2025 +2026 @@` hunk header). Before release a big countdown in the viewer's local time with ET beside it, reloading data at zero, driven by server time plus an offset. Signed out: one "Connect GitHub" button. Signed in: status block polling `/api/status` every 2 s while syncing (syncing with repo counter, ready with no numbers before release, no repos selected, needs reconnect, failed with retry), notify toggles (push, email) and "Choose repos on GitHub". After release: "Open your deck".
- `/auth/github`: redirect to GitHub authorize with a random `state` cookie (httpOnly, 10 min).
- `/auth/github/callback`: verify state, exchange code, seal tokens, upsert user, create session (rotate on login). With no installation redirect to `https://github.com/apps/<slug>/installations/new`. Otherwise enqueue initial sync and go to `/`.
- `/auth/logout`: form action.
- `/deck`: owner's full deck.
- `/u/[login]` and `/u/[login]/og.png`: redacted deck and a 1200x630 PNG (satori + resvg, cached by `generated_at`, login, commits, repos, streak and heatmap strip).
- `/settings`: share toggle, email picker limited to verified GitHub emails, push toggle, extra identities to confirm, refresh (6 h limit, after release), sign out, delete account (deletes every row, revokes the grant with `DELETE /applications/{client_id}/grant`, clears the cookie).
- `/api/status` (GET) and `/api/push` (POST, DELETE): check `Origin` manually.
- `/webhooks/github`: verify `X-Hub-Signature-256` timing-safe. `installation_repositories` and `installation created` enqueue a webhook resync. `installation deleted` and `github_app_authorization` revoked delete tokens and set `needs_reauth`. The deck stays.
- `/email/unsubscribe`: GET shows a confirm button, POST unsubscribes. Email carries `List-Unsubscribe` header.
- `/privacy`, `/healthz` (built).
- PWA: `src/service-worker.ts` handles `push` and `notificationclick` (opens `/deck`) plus manifest and icons. On iOS without standalone mode the push toggle explains Add to Home Screen.

### 4. Release notifications (`src/lib/server/notify/`)

- Worker checks every 15 s. Once `now >= RELEASE_AT`, loop over users with `email_opt_in = 1` or push subscriptions.
- Per user and channel: `INSERT OR IGNORE` a `sending` row, send, then mark `sent` or `failed`.
- Email: Resend batch API, chunks of 100, throttled. Plain text plus minimal HTML with one link and the unsubscribe link.
- Push: `web-push` with VAPID, TTL 24 h. 404 or 410 deletes the subscription.
- Users who connect after release get no notification.

### 5. Deck UI port (`src/lib/deck/`)

- `Deck.svelte` owns navigation: scroll snap, tap, keys, buttons, progress bar, count-up, `fit()`, reduced motion and `?still`.
- Each of the 14 cards is its own component in `cards/`, keeping the current CSS tokens, themes and hand-drawn SVG.
- `cards.ts` exports `selectCards(data)`: Eras when at least 2 repos, Streak at least 2 days, After midnight at least 1 late commit, Commit types at least 10 commits, each fun fact when its data exists, everything else always.
- With 0 commits, a single empty-state card links to repo selection.
- Copy rewritten generically in second person. Drop Josh-specific lines. "How this was counted" lists matched identities on the owner's deck only, plus skipped repos and reasons.
- Redaction: `src/lib/server/redact.ts`, server-only, applied before data leaves the server for `/u` and OG. Private repos become "a private repo" with a stable index. Private messages, files and quotes removed, dependent facts fall back or disappear. Identities and `skipped` removed.

## Tests (vitest, high-signal only)

1. Collector integration with a real temp git repo (time zones, two identities plus a stranger, rename, revert, lockfile, duplicate cherry-pick, a fork sharing SHAs), clone in file mode through aggregate.
2. Pure parsers, table-driven, ported from test_collect.py plus identity matching.
3. Access gate table (done).
4. Redaction: JSON.stringify contains none of the private names, messages, paths or emails, and selectCards still returns a valid deck.
5. Token sealing (done).
6. Webhook signature: valid, invalid, missing.
7. Queue (done).
8. Release notifier: run twice, one send per user and channel, push 410 removes the subscription, nothing before RELEASE_AT.
9. Smoke: bundle scan plus thin HTTP smoke.
