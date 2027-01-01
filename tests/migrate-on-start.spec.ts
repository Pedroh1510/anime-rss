import { listPendingMigrations } from '../src/scripts/migrate-on-start/history'
import { createThrowawayDatabase } from './helpers/throwaway-database'

const MIGRATIONS = 'prisma/migrations'
const LAST = '20261231180000_torrent_search_term'

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>

const pending = () => listPendingMigrations(database.prisma, MIGRATIONS)

beforeAll(async () => {
  database = await createThrowawayDatabase('migrate_on_start')
})

afterAll(() => database.drop())

it('follows a real database from empty to aligned, and refuses a broken history', async () => {
  const all = await pending()
  expect(all[0]).toBe('20240229220150_init')
  expect(all).toContain(LAST)
  // Only reads: the check must not create the history.
  expect(await database.prisma.$queryRaw`SELECT to_regclass('_prisma_migrations')::text AS name`).toEqual([
    { name: null },
  ])

  database.deployBefore(LAST)
  expect(await pending()).toEqual(all.slice(all.indexOf(LAST)))

  database.deployAll()
  expect(await pending()).toEqual([])

  await database.prisma.$executeRaw`UPDATE "_prisma_migrations" SET finished_at = NULL WHERE migration_name = ${LAST}`
  await expect(pending()).rejects.toThrow(LAST)

  await database.prisma.$executeRaw`DROP TABLE "_prisma_migrations"`
  await expect(pending()).rejects.toThrow('no migration history')
})
