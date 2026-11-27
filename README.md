# 2026 in code

A year of commits as a card deck. People connect GitHub through a read-only GitHub App and pick repos. A worker clones them shallowly and builds the deck, and every deck unlocks at the same moment (`RELEASE_AT`).

- SvelteKit 2 with Svelte 5 runes and adapter-node, `node:sqlite` in WAL mode
- `scripts/worker.ts` runs sync jobs, the pre-release sweep and release notifications
- `docs/PLAN.md` is the build plan, `DEPLOY.md` covers setup and operations

```sh
bun install
bun run dev
node scripts/worker.ts
bun run verify   # types, tests, build with client bundle scan, HTTP smoke
```
