# Digest pinned so builds are reproducible; Dependabot (docker ecosystem) bumps it.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
WORKDIR /app
# The local hooks in .husky never run in a build.
ENV HUSKY=0

# .npmrc must be present before install so min-release-age/ignore-scripts/engine-strict apply to the build too.
COPY package*.json .npmrc ./
RUN npm ci --silent
RUN npm run rebuild:approved

COPY prisma ./prisma/
RUN npx prisma generate

COPY . .
RUN npm run build

# ---

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HUSKY=0
# pg_dump (backup before migrations) refuses a server newer than itself; production runs Postgres 16.
RUN apk add --no-cache postgresql18-client

# Fresh prod-only install instead of `npm prune` in the builder: prune hung indefinitely on the
# Coolify build host (deployment wzlhj3ig8ps0nnktov1bk8fb, 2026-10-19) while passing locally.
COPY --chown=node:node package*.json .npmrc ./
RUN npm ci --omit=dev --silent
# Only prod packages whose install scripts matter. Prisma's are left out: what they would download comes from the builder.
RUN npm rebuild msgpackr-extract protobufjs --foreground-scripts --ignore-scripts=false
# Generated client (query engine included) comes from the builder, so no second `prisma generate`.
COPY --from=builder --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
# Engines of `prisma migrate deploy`, run by migrate-on-start; the install script that downloads them is off here.
# The CLI refuses to run when any of them is missing, the query engine included.
COPY --from=builder --chown=node:node /app/node_modules/@prisma/engines ./node_modules/@prisma/engines
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/dist ./dist

# Port comes from PORT (legacy lowercase `port` still honoured), default 3033 — see resolvePort.
EXPOSE 3033
USER node
# node fetch instead of curl/wget: no extra binary in the image. Coolify gates deploys on this.
# The start period covers a backup and migration: 27 s for a database of production size with half a CPU. It ends at the
# first healthy answer, so a start without migrations does not wait for it.
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||process.env.port||3033)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Backs up and migrates the database, then runs the same command as `npm run start:prod`: telemetry must load before
# the app modules. exec makes the app PID 1, so it gets SIGTERM straight from Docker.
CMD ["sh", "-c", "node dist/scripts/migrate-on-start/main.js && exec node --import ./dist/telemetry.js dist/main"]
