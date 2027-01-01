import { listPendingMigrations } from '../src/scripts/migrate-on-start/history'
import { createThrowawayDatabase } from './helpers/throwaway-database'

const MIGRATIONS = 'prisma/migrations'
const MANGA_TABLES = '20270101110000_add_manga_tables'

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>

const pending = () => listPendingMigrations(database.prisma, MIGRATIONS)

beforeAll(async () => {
  database = await createThrowawayDatabase('migrate_on_start')
})

afterAll(() => database.drop())

it('follows a real database from empty to aligned, and refuses a broken history', async () => {
  const all = await pending()
  expect(all[0]).toBe('20240229220150_init')
  expect(all).toContain(MANGA_TABLES)
  // Only reads: the check must not create the history.
  expect(await database.prisma.$queryRaw`SELECT to_regclass('_prisma_migrations')::text AS name`).toEqual([
    { name: null },
  ])

  database.deployBefore(MANGA_TABLES)
  expect(await pending()).toEqual(all.slice(all.indexOf(MANGA_TABLES)))

  database.deployAll()
  expect(await pending()).toEqual([])

  await database.prisma
    .$executeRaw`UPDATE "_prisma_migrations" SET finished_at = NULL WHERE migration_name = ${MANGA_TABLES}`
  await expect(pending()).rejects.toThrow(MANGA_TABLES)

  await database.prisma.$executeRaw`DROP TABLE "_prisma_migrations"`
  await expect(pending()).rejects.toThrow('no migration history')
})
