# Anime RSS Server

> NestJS server that automates anime torrent management via RSS feed scraping and qBittorrent integration.

![Node.js](https://img.shields.io/badge/node-%3E%3D26-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)
![Docker](https://img.shields.io/badge/docker-ready-blue)

---

## Features

- Scrapes RSS feeds from **Nyaa** and **Erai-raws**
- Processes entries through **BullMQ** queues with retry and concurrency control
- Manages downloads via **qBittorrent** (add, stop, delete torrents)
- REST API with **Swagger** documentation
- Queue monitoring dashboard via **BullBoard**
- CSV import/export for anime data management
- Tag management for organizing anime entries

---

## Prerequisites

- [Node.js 26+](https://nodejs.org/)
- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/)

> The included Docker Compose spins up **PostgreSQL 16**, **Redis 7**, and **qBittorrent** automatically — no manual installation required.

---

## Setup

### 1. Clone and install dependencies

```bash
git clone https://github.com/Pedroh1510/media-server.git
cd media-server
npm ci
```

### 2. Configure environment variables

```bash
cp .env.example .env.development
```

Edit `.env.development` with your values (see [Environment Variables](#environment-variables)).

### 3. Start infrastructure services

```bash
npm run services:up
```

This starts PostgreSQL (port 5432), Redis (port 6379), and qBittorrent WebUI (port 8080).

### 4. Apply database schema

```bash
npm run migration:dev
```

A dev database created with the old `prisma db push` has no migration history: recreate it with
`npx dotenv -e .env.development -- npx prisma migrate reset`, which **erases its data**.

### 5. Start the development server

```bash
npm run start:dev
```

The API will be available at `http://localhost:3033`.

---

## Environment Variables

Copy `.env.example` to your environment file and fill in the values:

| Variable                   | Description                                                                    | Required |
| -------------------------- | ------------------------------------------------------------------------------ | -------- |
| `DATABASE_URL`             | PostgreSQL connection string (e.g. `postgresql://user:pass@localhost:5432/db`) | Yes      |
| `POSTGRES_USER`            | PostgreSQL username (used by Docker Compose)                                   | Yes      |
| `POSTGRES_PASSWORD`        | PostgreSQL password (used by Docker Compose)                                   | Yes      |
| `REDIS`                    | Redis connection string (e.g. `redis://localhost:6379`)                        | Yes      |
| `url_torrent`              | qBittorrent WebUI URL (e.g. `http://localhost:8080`)                           | Yes      |
| `user_torrent`             | qBittorrent username                                                           | Yes      |
| `pass_torrent`             | qBittorrent password                                                           | Yes      |
| `host`                     | Application host                                                               | No       |
| `DOMAIN`                   | External domain for network configuration                                      | No       |
| `ERAI_TOKEN`               | Token of the personal Erai-raws feed (`&token=` in the feed URL)               | No       |
| `ERAI_USER_AGENT`          | User-Agent sent to the Erai feed                                               | No       |
| `ERAI_RATE_MS`             | Minimum gap between two Erai requests (default `60000`); process env only, `.env` files are ignored | No       |
| `ERAI_TERM_COOLDOWN_S`     | Seconds before the same term is searched on Erai again (default `86400`)       | No       |
| `DB_BACKUP_DIR`            | Folder of the backups made before migrations (default `/app/db-backups`)       | No       |
| `PGADMIN_DEFAULT_EMAIL`    | PgAdmin login email (optional, for DB UI)                                      | No       |
| `PGADMIN_DEFAULT_PASSWORD` | PgAdmin login password                                                         | No       |
| `TZ`                       | Timezone (default: `America/Sao_Paulo`)                                        | No       |

**Config loading order:** `.env.local` → `.env.development` → `.env`

---

## Architecture

### Queue Flow

```
QueueSchedulerService (cron)
    └─→ ScanQueueProcessor
            └─→ ExtractorService
                    (Nyaa inline; Erai via the `Scan erai` queue)
                        └─→ AnimeQueueProcessor
                                └─→ BittorrentService
                                        └─→ qBittorrent (download)
```

### Erai rate limiting

Every Erai request (hourly scan, `scan-all`, `/extractor/erai`, Sonarr `/rss?q=` searches) is a job in the
`Scan erai` queue, processed one at a time at most once per `ERAI_RATE_MS`.

- A term is searched at most once per `ERAI_TERM_COOLDOWN_S`; repeated Sonarr searches are dropped.
- 502 / 403 / 429, or a 2xx that is not RSS, means Erai blocked the client: the whole source is locked
  for 24h (`erai:locked` in Redis) and every Erai job is dropped until it expires.
- 500 / 503 / 504 / network errors retry 3 times with exponential backoff; 404 counts as no results.
- Failures are counted in `rss_source_errors{source,status}` (`locked`, `error`, `not_found`).

Unlock before the 24h expire (only if you know the block is gone):

```bash
docker exec <redis-container> redis-cli DEL erai:locked
```

### Module Structure

| Module        | Path                    | Responsibility                                        |
| ------------- | ----------------------- | ----------------------------------------------------- |
| **adm**       | `src/domain/adm/`       | Torrent management, CSV import/export, tag management |
| **extractor** | `src/domain/extractor/` | RSS feed scrapers and scan job coordination           |
| **nyaa-name** | `src/domain/nyaa-name/` | Nomes no Nyaa: other names of a Sonarr series         |
| **rss**       | `src/domain/rss/`       | RSS feed storage and retrieval                        |
| **shared**    | `src/domain/shared/`    | CSV, XML, torrent parsing, image download utilities   |
| **status**    | `src/domain/status/`    | Health check endpoint                                 |
| **infra**     | `src/infra/`            | Prisma database client, qBittorrent service adapter   |
| **jobs**      | `src/jobs/`             | BullMQ queue processors and cron scheduler            |

---

## API Reference

Interactive documentation is available at `http://localhost:3033/docs` (Swagger UI).

Queue monitoring dashboard: `http://localhost:3033/queues` (BullBoard).

### Endpoints Summary

| Method   | Path                         | Description               |
| -------- | ---------------------------- | ------------------------- |
| `GET`    | `/status`                    | Health check              |
| `GET`    | `/adm/torrents`              | List active torrents      |
| `GET`    | `/adm/torrents/concluded`    | List concluded torrents   |
| `PATCH`  | `/adm/torrents/:hash/stop`   | Stop a torrent            |
| `DELETE` | `/adm/torrents/:hash`        | Delete a torrent          |
| `GET`    | `/adm/export-data`           | Export anime data as CSV  |
| `GET`    | `/adm/tags`                  | List tags                 |
| `POST`   | `/adm/tags`                  | Add `acceptedTags`, `verifyTags` or `englishGroups` |
| `GET`    | `/adm/nyaa-names`            | List the Nomes no Nyaa (`?tvdbId=` for one series) |
| `GET`    | `/adm/nyaa-names/preview`    | Releases that have `?name=`, without saving |
| `POST`   | `/adm/nyaa-names`            | Add a Nome no Nyaa (`name`, `tvdbId`, `seriesTitle`) |
| `DELETE` | `/adm/nyaa-names/:id`        | Delete a Nome no Nyaa     |
| `POST`   | `/adm/cache-clean`           | Clean cache               |
| `GET`    | `/extractor/scan`            | Trigger RSS scan          |
| `GET`    | `/extractor/scan-all`        | Trigger full RSS scan     |
| `GET`    | `/rss/:site`                 | Get RSS entries by source |

---

## Tests

```bash
# Run all tests (unit + integration)
npm run test:nest

# Unit tests only, sequential (CI mode)
npm run test:ci

# With coverage report
npm run test:nest:coverage

# Run a single test file
npx jest --config jest.config.ts src/domain/adm/adm.service.spec.ts
```

> Integration tests in `tests/` require running infrastructure services (`npm run services:up`). They have a 60s timeout.

---

## Deploy

Production runs on Coolify, which builds this `Dockerfile` from `main` after CI passes (`.github/workflows/deploy.yml`). No image is published to Docker Hub.

Build locally:

```bash
docker build -t anime-rss .
```

### Migrations when the container starts

The image runs `dist/scripts/migrate-on-start/main.js` before the app:

1. Compares `prisma/migrations/` with the `_prisma_migrations` table, only reading. Nothing pending: the app starts, no backup.
2. With pending migrations, `pg_dump` saves the app tables to `DB_BACKUP_DIR`, and the 10 newest backups are kept. The
   external tables (below) are left out. Only a file ending in `.dump` is a complete backup.
3. `prisma migrate deploy` applies them, and the app starts.

If a step fails, the container exits with an error, and the log has the reason and the backup path, if there is one. On
Coolify, the old container stays up.

- **The backup folder must be a mounted volume** that uid 1000 can write to. It is never created: a backup inside the
  container would be lost with it.
- **The old app is still running while migrations are applied**, and stays if the new one fails afterwards. Every migration
  has to work with the previous version: to drop or rename a column, first ship the code that does not use it.
- **Automatic migrations are for structure only.** A data migration that needs review is a separate script in
  `src/scripts/`, run by hand after an explicit yes.
- **`prisma db push` is not used in production**: it leaves no history.
- **External tables:** production also has tables with data that the app does not use: the `Torrent_backup_*` copies made by
  data migrations and the leftovers of an old manga feature (`Mangas`, `MangasCatalog`, `Chapters`, `SiteManga`,
  `SiteMangaSelector`). They are listed in `src/infra/database/external-tables.ts`, so that `migrate dev` does not write a
  `DROP TABLE` for them. Nothing may drop or change them.

**History missing** (`the database has tables but no migration history`): the schema came from `db push` or from SQL run by
hand. Check that the database matches `schema.prisma`, then mark each migration it already has, from this image:

```bash
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma   # only external tables may differ
npx prisma migrate resolve --applied <name>                                                     # once per migration
npx prisma migrate status
```

**Failed migration** (`has a migration that failed or was interrupted`): check what it left in the database and undo it, then
run `npx prisma migrate resolve --rolled-back <name>`. The next start tries it again. A container stopped in the middle of a
migration ends up here too.

**Restoring a backup:** stop the app and use the `pg_restore` of this image (the one from Postgres 16 cannot read the file).
It drops and recreates the app tables:

```bash
# PGHOST, PGUSER, PGPASSWORD and PGDATABASE pointing to the database
pg_restore --clean --if-exists --no-owner --schema=public -d "$PGDATABASE" /app/db-backups/anime-rss-<date>.dump
```

Against Postgres 16 it reports `unrecognized configuration parameter "transaction_timeout"` and exits with 1. That error is
expected and does not affect the data; any other is not.

---

## License

MIT © [Pedro Henrique](https://github.com/Pedroh1510)

## Análise estática (SAST)

`npm run sast` roda a mesma análise do CI, com as regras do [sast-rules](https://github.com/Pedroh1510/sast-rules). Só achado novo reprova; os antigos ficam em `.sast-baseline.json`, que só pode diminuir (`npm run sast -- --update-baseline` depois de corrigir). Falso positivo: `// nosemgrep: <regra> — <motivo>`.

## Checagens locais (hooks do git)

Os hooks ficam em `.husky/` e param na primeira falha:

| Hook | O que roda |
|------|------------|
| `pre-commit` | `lint-staged` (ESLint com Prettier corrige os arquivos JS/TS staged; aviso também reprova) e gitleaks no que está staged |
| `pre-push` | `prisma generate`, `npm run typecheck`, `npm run test:ci`, `npm run sast` e `npm run audit:ci`; push que só apaga branch não roda nada |

Só no CI: lint do repo inteiro, cobertura mínima dos testes, build e gitleaks em todos os commits do PR.

**Instalação:** `npm ci && npm run rebuild:approved`. Os hooks usam o Node do `.nvmrc`: se o do `PATH` for mais antigo, procuram no [mise](https://mise.jdx.dev); sem ele, param com uma mensagem. O gitleaks vem do `PATH` ou, se faltar, do mise, que baixa a versão do `ci.yml`; sem nenhum dos dois, o commit é barrado. O `npm run sast` baixa o Opengrep sozinho.

**Quem chama os hooks** são os hooks globais do repo `workstation`, que rodam `.husky/<nome>` nos repos próprios. Não rode `npx husky` nem ponha `husky` no `prepare`: isso troca os hooks globais pelos do repo e desliga a proteção da `main`. Sem os hooks globais, rode `.husky/pre-commit` e `.husky/pre-push` à mão.

`HUSKY=0` desliga os dois hooks; o CI e o `Dockerfile` já usam.
