# Bun installs and builds, Node 26 runs. The worker and admin CLIs run as
# plain `node scripts/*.ts` with Node's type stripping, so the runtime image
# needs the source tree and production node_modules next to build/.

FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run prepare && bunx vite build && bun scripts/check-client-bundle.ts

FROM oven/bun:1 AS prod-deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts

FROM node:26-slim AS runtime
WORKDIR /app
RUN apt-get update \
	&& apt-get install -y --no-install-recommends git ca-certificates tini \
	&& rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
	PORT=3000 \
	DATABASE_PATH=/app/data/in-code.db \
	WORK_DIR=/tmp/in-code

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
COPY migrations ./migrations
COPY src ./src
COPY scripts ./scripts

# SQLite in WAL mode needs the directory writable for its -wal and -shm files,
# and it must be local disk, not NFS.
RUN mkdir -p /app/data
VOLUME ["/app/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
	CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# git leaves orphaned helpers (git-remote-https, index-pack) behind, and node
# as PID 1 never reaps them, so tini runs as PID 1 instead.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "build/index.js"]
