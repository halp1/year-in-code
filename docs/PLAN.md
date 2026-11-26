# Plan: "2026 in code" as a public web app

This is the build plan the app was implemented from. See DEPLOY.md for operations.

## Goal

Turn the one-off Wrapped page into a SvelteKit + SQLite app in Docker.

- Anyone can connect GitHub through a read-only GitHub App and pick their repos. Their deck is computed in the background.
- Decks unlock for everyone at **Dec 15, 2026, 12:00 PM ET (`2026-12-15T17:00:00Z`)**. People can connect before or after that moment.
- Extras: an opt-in public share link with a preview image, email at release, web push at release, and an admin early preview that normal users cannot detect in any way.

## Success criteria

1. A new user connects, picks repos on GitHub and sees sync progress. A deck matching the current design is ready within minutes. Before release they see a countdown and never their numbers.
2. At release, the countdown flips without a manual reload. Every opted-in user gets exactly one email and one push per device.
3. Allowlisted admins see their full deck and share page before release. No route, string, flag, header or payload difference exposes that the feature exists.
4. Public share pages never contain private repo names, private commit messages, file paths from private repos or email addresses.
5. With Josh's account, the deck reproduces the original page's numbers within normal differences (installed repos only).
6. `docker compose up` runs web + worker on one SQLite volume. All tests pass and the client bundle scan is clean.

## Subsystems

1. Collector: GitHub API client with token refresh, bare shallow clones, `git log --numstat` analysis ported from collect.py, identity matching, job queue and worker.
2. Access: `released(now)`, `canViewOwnDeck`, `canViewShare` are the only gates. Admin preview reuses the public routes and is evaluated only in server load functions.
3. Web app: landing with countdown and status, GitHub auth, `/deck`, `/u/[login]` with OG image, settings, webhooks, unsubscribe, privacy, healthz, PWA push.
4. Release notifications: idempotent per user and channel through `release_sends`.
5. Deck UI port: one component per card, `selectCards(data)`, server-side redaction for share pages.

## Assumptions

- Only repos where the app is installed count. Contributions to other people's repos are out of scope for v1.
- Decks cover commits whose author-local date falls in 2026, through the latest sync.
- The operator supplies the domain, the GitHub App, Resend and VAPID credentials, and the admin GitHub ids at deploy time.
