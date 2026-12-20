# syntax=docker/dockerfile:1
# Multi-stage image for the Next.js app (standalone output) and the migration job.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

# One-shot job: applies SQL migrations, then exits. Runs before the web service starts.
FROM deps AS migrate
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY tsconfig.json ./
CMD ["pnpm", "db:migrate"]

# Background worker: runs search jobs from the queue (pg-boss). Same source, run with tsx.
FROM deps AS worker
ENV NODE_ENV=production
COPY . .
CMD ["pnpm", "worker"]

FROM node:22-bookworm-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/api/saglik').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
