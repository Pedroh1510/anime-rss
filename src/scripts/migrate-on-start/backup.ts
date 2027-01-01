import { execFile } from 'node:child_process'
import { access, constants, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { EXTERNAL_TABLES } from '../../infra/database/external-tables'

const run = promisify(execFile)

const BACKUPS_TO_KEEP = 10
const DUMP_NAME = /^anime-rss-[\dTZ-]+\.dump$/
const PARTIAL_NAME = /^anime-rss-[\dTZ-]+\.dump\.partial$/
const PRIVATE_FILE = 0o600

export interface BackupOptions {
  dir: string
  /** libpq variables. The password goes here because every user of the host can read process arguments. */
  environment: Record<string, string>
  schema: string
  command?: string
  now?: Date
}

/** Never creates the folder: without the mounted volume, the backup would be lost with the container. */
async function assertUsableDir(dir: string): Promise<void> {
  try {
    if (!(await stat(dir)).isDirectory()) throw new Error('it is not a folder')
    await access(dir, constants.W_OK | constants.X_OK)
  } catch (error) {
    throw new Error(
      `cannot write to the backup folder ${dir}; mount a volume the container user can write to: ${(error as Error).message}`
    )
  }
}

async function dumpTo(path: string, { environment, schema, command = 'pg_dump' }: BackupOptions): Promise<void> {
  // Created first, so pg_dump writes into a file that is already private.
  await writeFile(path, '', { mode: PRIVATE_FILE })
  // Leaves out the known external tables instead of listing the ones of schema.prisma: a pending migration may drop a
  // table this version no longer declares, and that is the one the backup must have.
  // pg_dump keeps the sequence of an excluded table, and restoring it would change that table's next id.
  const exclusions = EXTERNAL_TABLES.flatMap((name) => [name, `${name}_id_seq`]).map(
    (name) => `--exclude-table="${schema}"."${name}"`
  )
  const args = ['--format=custom', '--no-password', `--schema="${schema}"`, ...exclusions, `--file=${path}`]
  await run(command, args, { env: { PATH: process.env.PATH, ...environment } })
  const { size } = await stat(path)
  if (!size) throw new Error('pg_dump wrote an empty backup')
}

/**
 * Dumps the app tables into `dir` and answers the path. The file gets its final name only once complete, so every
 * `.dump` is a whole backup.
 * @example await backUpDatabase({ dir: '/app/db-backups', environment: { PGHOST: 'db' }, schema: 'public' })
 */
export async function backUpDatabase(options: BackupOptions): Promise<string> {
  const { dir, now = new Date() } = options
  await assertUsableDir(dir)
  const path = join(dir, `anime-rss-${now.toISOString().replace(/[:.]/g, '-')}.dump`)
  const partialPath = `${path}.partial`
  try {
    await dumpTo(partialPath, options)
    await rename(partialPath, path)
  } catch (error) {
    await rm(partialPath, { force: true })
    throw error
  }
  return path
}

/** Keeps the 10 newest dumps and removes the partial ones, left by a container killed halfway. */
export async function pruneBackups(dir: string): Promise<void> {
  const names = await readdir(dir)
  // The timestamp in the name sorts by age.
  const expired = names
    .filter((name) => DUMP_NAME.test(name))
    .sort()
    .slice(0, -BACKUPS_TO_KEEP)
  const partials = names.filter((name) => PARTIAL_NAME.test(name))
  await Promise.all([...expired, ...partials].map((name) => rm(join(dir, name), { force: true })))
}
