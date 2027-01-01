import { PrismaClient } from '@prisma/client'
import { readdir } from 'node:fs/promises'

const HISTORY_TABLE = '_prisma_migrations'

export interface HistoryEntry {
  name: string
  isFinished: boolean
  isRolledBack: boolean
}

export interface MigrationState {
  /** Migration folders of this version of the app. */
  files: string[]
  /** Tables of the database, the history one included. */
  tables: string[]
  history: HistoryEntry[]
}

/**
 * Names of the migrations not applied yet, oldest first. Throws when the history cannot be trusted: applying
 * migrations on top of it could run again what the database already has.
 * @example pendingMigrations({ files: ['1_init', '2_tags'], tables: ['_prisma_migrations'], history }) // ['2_tags']
 */
export function pendingMigrations({ files, tables, history }: MigrationState): string[] {
  if (!history.length && tables.some((name) => name !== HISTORY_TABLE)) {
    throw new Error(
      `the database has tables but no migration history (${HISTORY_TABLE}). Nothing was applied. Align the history ` +
        'once with `prisma migrate resolve --applied <name>` for each migration the database already has; see the README'
    )
  }
  const failed = history.filter((entry) => !entry.isFinished && !entry.isRolledBack)
  if (failed.length) {
    throw new Error(
      `${HISTORY_TABLE} has a migration that failed or was interrupted: ${failed.map(({ name }) => name).join(', ')}. ` +
        'Nothing was applied. Fix the database and then run `prisma migrate resolve`; see the README'
    )
  }
  const applied = new Set(history.filter((entry) => !entry.isRolledBack).map(({ name }) => name))
  return files.filter((name) => !applied.has(name)).sort()
}

async function readHistory(prisma: PrismaClient): Promise<HistoryEntry[]> {
  return prisma.$queryRaw<HistoryEntry[]>`
    SELECT migration_name AS name, finished_at IS NOT NULL AS "isFinished", rolled_back_at IS NOT NULL AS "isRolledBack"
    FROM "_prisma_migrations"`
}

/** Compares the migrations folder with the database. Only reads. */
export async function listPendingMigrations(prisma: PrismaClient, migrationsDir: string): Promise<string[]> {
  const entries = await readdir(migrationsDir, { withFileTypes: true })
  const rows = await prisma.$queryRaw<{ name: string }[]>`
    SELECT c.relname::text AS name
    FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema() AND c.relkind IN ('r', 'p')`
  const tables = rows.map(({ name }) => name)
  return pendingMigrations({
    files: entries.filter((entry) => entry.isDirectory()).map(({ name }) => name),
    tables,
    history: tables.includes(HISTORY_TABLE) ? await readHistory(prisma) : [],
  })
}
