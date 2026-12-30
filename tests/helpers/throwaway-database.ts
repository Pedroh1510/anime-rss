import { PrismaClient } from '@prisma/client'
import { parse } from 'dotenv'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

const MIGRATION_NAME = /^\d{14}_/

function runPrisma(databaseUrl: string, args: string[]) {
  const env = { ...process.env, DATABASE_URL: databaseUrl }
  const result = spawnSync('npx', ['prisma', ...args], { env, encoding: 'utf-8' })
  if (result.status !== 0) throw new Error(`prisma ${args.join(' ')} failed: ${result.stdout}${result.stderr}`)
}

/**
 * Creates an empty database in the dev Postgres (npm run services:up), or in the server of TEST_DATABASE_URL,
 * to run the real migrations against. Call `drop` at the end.
 * @example const database = await createThrowawayDatabase('release_identity')
 */
export async function createThrowawayDatabase(prefix: string) {
  const serverUrl = process.env.TEST_DATABASE_URL ?? parse(readFileSync('.env.development')).DATABASE_URL
  const name = `${prefix}_${process.pid}`
  const url = new URL(serverUrl)
  url.pathname = `/${name}`

  const onServer = async (sql: string) => {
    const server = new PrismaClient({ datasourceUrl: serverUrl })
    await server.$executeRawUnsafe(sql).finally(() => server.$disconnect())
  }
  const deploy = (prismaDir: string) =>
    runPrisma(url.href, ['migrate', 'deploy', '--schema', join(prismaDir, 'schema.prisma')])

  await onServer(`CREATE DATABASE ${name}`)
  const prisma = new PrismaClient({ datasourceUrl: url.href })

  return {
    prisma,
    /** Applies every migration older than `migration`. */
    deployBefore(migration: string) {
      const dir = mkdtempSync(join(tmpdir(), 'prisma-legacy-'))
      const isOlder = (path: string) => !MIGRATION_NAME.test(basename(path)) || basename(path) < migration
      try {
        cpSync('prisma', dir, { recursive: true, filter: isOlder })
        deploy(dir)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    deployAll: () => deploy('prisma'),
    runFile: (file: string) => runPrisma(url.href, ['db', 'execute', '--url', url.href, '--file', file]),
    async drop() {
      await prisma.$disconnect()
      await onServer(`DROP DATABASE IF EXISTS ${name}`)
    },
  }
}
