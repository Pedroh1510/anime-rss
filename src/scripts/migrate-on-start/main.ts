// First half of the container command (Dockerfile): the app starts only when this exits with 0.
//   node dist/scripts/migrate-on-start/main.js
import { PrismaClient } from '@prisma/client'
import { resolve } from 'node:path'
import pino from 'pino'

import { pinoOptions } from '../../infra/telemetry/logger'
import { backUpDatabase, pruneBackups } from './backup'
import { parseDatabaseUrl } from './database-url'
import { deployMigrations } from './deploy'
import { listPendingMigrations } from './history'
import { migrateOnStart } from './start'

const DEFAULT_BACKUP_DIR = '/app/db-backups'

const log = pino(pinoOptions())

async function main(): Promise<void> {
  const { environment, schema, secrets } = parseDatabaseUrl(process.env.DATABASE_URL)
  const dir = process.env.DB_BACKUP_DIR || DEFAULT_BACKUP_DIR
  const prisma = new PrismaClient()
  try {
    const isReady = await migrateOnStart({
      steps: {
        listPending: () => listPendingMigrations(prisma, resolve('prisma/migrations')),
        backUp: () => backUpDatabase({ dir, environment, schema }),
        pruneBackups: () => pruneBackups(dir),
        migrate: () => deployMigrations(),
      },
      log,
      secrets,
    })
    process.exitCode = isReady ? 0 : 1
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: Error) => {
  log.error(`Startup failed: ${error.message}`)
  process.exitCode = 1
})
