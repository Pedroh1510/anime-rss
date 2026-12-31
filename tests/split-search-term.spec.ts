import { runSplit } from '../src/scripts/split-search-term/run'
import { createThrowawayDatabase } from './helpers/throwaway-database'

const MIGRATION = '20261231180000_torrent_search_term'
const MIGRATION_FILE = `prisma/migrations/${MIGRATION}/migration.sql`
const ROLLBACK_FILE = `prisma/migrations/${MIGRATION}/rollback.sql`
const TERMS = 'Frieren\nDelicious in Dungeon\n'

const day = (n: number) => new Date(Date.UTC(2026, 0, n))
const hashOf = (id: number) => id.toString(16).padStart(40, '0')

// [title, has infohash, dn, size]; ids follow this order, starting at 1.
const ROWS: [string, boolean, string, bigint | null][] = [
  ['Frieren [A] Sousou - 01', true, 'Sousou - 01.mkv', null],
  ['Delicious in Dungeon Dungeon Meshi S01E01', true, 'Dungeon.Meshi.S01E01.mkv', null],
  ['Desconhecida [A] Outra - 01', true, 'Outra - 01.mkv', null],
  ['Frieren S01E01 1080p', true, 'Frieren.S01E01.1080p.mkv', null],
  // 5-6: without infohash the title is the identity, so they become one row
  ['[B] Sousou - 02', false, 'x', 10n],
  ['Frieren [B] Sousou - 02', false, 'y', 30n],
]

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>
let prisma: typeof database.prisma

/** Writes as the app version before the column does: it does not know it. */
const insertAsOldVersion = ([title, hasInfohash, dn, size]: (typeof ROWS)[number], id: number) => {
  const infohash = hasInfohash ? hashOf(id) : null
  const magnet = infohash ? `magnet:?xt=urn:btih:${infohash}&dn=${dn}` : `magnet:?dn=${dn}`
  return prisma.$executeRaw`INSERT INTO "Torrent" (title, magnet, infohash, "pubDate", size, "languageMarker")
    VALUES (${title}, ${magnet}, ${infohash}, ${day(id)}, ${size}, 'Legenda EN')`
}
const allRows = () => prisma.torrent.findMany({ orderBy: { id: 'asc' } })
const titles = async () => (await allRows()).map((row) => [row.id, row.title, row.searchTerm])
const backupRows = () => prisma.$queryRaw<unknown[]>`SELECT * FROM "Torrent_backup_prefixo_20261231" ORDER BY id`

let original: Awaited<ReturnType<typeof allRows>>
let migrated: typeof original

beforeAll(async () => {
  database = await createThrowawayDatabase('split_search_term')
  prisma = database.prisma
  database.deployBefore(MIGRATION)
  for (const [index, row] of ROWS.entries()) await insertAsOldVersion(row, index + 1)
  database.deployAll()
  original = await allRows()
})

afterAll(() => database?.drop())

// The steps run in order against the same database.
describe('separação do termo de busca', () => {
  it('a coluna nasce vazia, pode ser criada de novo e a versão antiga continua gravando', async () => {
    database.runFile(MIGRATION_FILE)
    expect(original.map((row) => row.searchTerm)).toEqual(ROWS.map(() => null))
    await insertAsOldVersion(['[Z] Versão antiga', true, 'z', null], 90)
    await prisma.torrent.delete({ where: { infohash: hashOf(90) } })
  })

  it('o dry-run só imprime o relatório', async () => {
    const report = await runSplit({ prisma, terms: TERMS, isApply: false })
    expect(report).toContain('dry-run')
    expect(report).toContain('Separadas: 3')
    expect(report).toContain('Juntadas por título repetido (sem infohash): 1')
    expect(report).toContain('No formato "X [Grupo]" que ficaram: 1')
    expect(report).toContain('Desconhecida')
    expect(await allRows()).toEqual(original)
    const [{ backup }] = await prisma.$queryRaw<{ backup: string | null }[]>`
      SELECT to_regclass('"Torrent_backup_prefixo_20261231"')::text AS backup`
    expect(backup).toBeNull()
  })

  it('recusa uma lista de termos vazia', async () => {
    await expect(runSplit({ prisma, terms: ' \n', isApply: true })).rejects.toThrow('termos')
  })

  it('separa, junta os repetidos sem infohash e guarda a tabela original', async () => {
    await runSplit({ prisma, terms: TERMS, isApply: true })
    migrated = await allRows()
    expect(await titles()).toEqual([
      [1, '[A] Sousou - 01', 'Frieren'],
      [2, 'Dungeon Meshi S01E01', 'Delicious in Dungeon'],
      [3, 'Desconhecida [A] Outra - 01', null],
      [4, 'Frieren S01E01 1080p', null],
      [5, '[B] Sousou - 02', 'Frieren'],
    ])
    expect(migrated[4]).toMatchObject({ size: 30n, pubDate: day(5), magnet: 'magnet:?dn=x' })
    expect(await backupRows()).toEqual(original)
  })

  it('pode rodar de novo: só mexe no que a versão antiga gravou no intervalo', async () => {
    await insertAsOldVersion(['Frieren [C] Sousou - 03', true, 'w', null], 91)
    await runSplit({ prisma, terms: TERMS, isApply: true })

    const late = await prisma.torrent.findUniqueOrThrow({ where: { infohash: hashOf(91) } })
    expect(late).toMatchObject({ title: '[C] Sousou - 03', searchTerm: 'Frieren' })
    expect((await allRows()).filter(({ id }) => id !== late.id)).toEqual(migrated)
    expect(await backupRows()).toHaveLength(original.length + 1)
  })

  it('o rollback devolve os títulos com o termo na frente, inclusive os gravados pela versão nova', async () => {
    await prisma.torrent.deleteMany({ where: { infohash: hashOf(91) } })
    const data = { title: '[N] Sousou - 04', searchTerm: 'Frieren', infohash: hashOf(92), magnet: 'm', pubDate: day(1) }
    const { id } = await prisma.torrent.create({ data })

    database.runFile(ROLLBACK_FILE)

    const rows = await allRows()
    expect(rows.find((row) => row.id === id)).toMatchObject({ title: 'Frieren [N] Sousou - 04', searchTerm: null })
    expect(rows.filter((row) => row.id !== id)).toEqual(original)
  })
})
