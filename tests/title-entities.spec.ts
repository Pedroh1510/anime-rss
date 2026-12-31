import { decodeEntryTitle } from '../src/utils/title-entities'
import { createThrowawayDatabase } from './helpers/throwaway-database'

const MIGRATION = '20261230130000_decode_title_entities'
const NEXT_MIGRATION = '20261231120000_language_marker'
const MIGRATION_FILE = `prisma/migrations/${MIGRATION}/migration.sql`
const ROLLBACK_FILE = `prisma/migrations/${MIGRATION}/rollback.sql`

const day = (n: number) => new Date(Date.UTC(2026, 0, n))
const hashOf = (id: number) => id.toString(16).padStart(40, '0')

interface Row {
  title: string
  hasInfohash: boolean
  pubDay?: number
  size?: bigint
}

// ids follow this order, starting at 1.
const ROWS: Row[] = [
  { title: '[Judas] Kashita Maryoku wa &#34;Revo Barai&#34; de Kyousei', hasInfohash: true },
  { title: '[AnoZu] I&#39;ll Cash &#x26; Go &#X27;', hasInfohash: true },
  { title: '&quot;A&quot; &apos;B&apos; &lt;C&gt; D &amp; E&hellip; F &ndash; G', hasInfohash: true },
  // Decoded once, in a single pass
  { title: '&#38;lt; &amp;#39;', hasInfohash: true },
  // Already right: an "&" that is not an entity
  { title: 'Tom & Jerry; "R&D" &#39 &naoexiste;', hasInfohash: true },
  // 6-7: different torrents may share a title
  { title: "[B] It's", hasInfohash: true },
  { title: '[B] It&#39;s', hasInfohash: true },
  // 8-10: without infohash the title is the identity, so they become one row
  { title: '[C] It&#39;s', hasInfohash: false, pubDay: 3, size: 10n },
  { title: "[C] It's", hasInfohash: false, pubDay: 1 },
  { title: '[C] It&#x27;s', hasInfohash: false, pubDay: 2, size: 30n },
  // 11-12: 12 takes the title 11 has now, which must not count as a collision
  { title: '[D] &#39;', hasInfohash: false },
  { title: '[D] &amp;#39;', hasInfohash: false },
]

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>
let prisma: typeof database.prisma

// The table as it was at this migration: the Prisma client also knows the columns that came later.
const COLUMNS = { id: true, magnet: true, title: true, infohash: true, pubDate: true, size: true }
const allRows = () => prisma.torrent.findMany({ select: COLUMNS, orderBy: { id: 'asc' } })
const backupRows = () => prisma.$queryRaw<{ id: number }[]>`
  SELECT * FROM "Torrent_backup_entidades_20261230" ORDER BY id`

let original: Awaited<ReturnType<typeof allRows>>
let migrated: typeof original

beforeAll(async () => {
  database = await createThrowawayDatabase('title_entities')
  prisma = database.prisma
  database.deployBefore(MIGRATION)
  for (const [index, { title, hasInfohash, pubDay = 1, size = null }] of ROWS.entries()) {
    const infohash = hasInfohash ? hashOf(index + 1) : null
    const magnet = infohash ? `magnet:?xt=urn:btih:${infohash}` : `magnet:?dn=${index + 1}`
    await prisma.torrent.create({ data: { title, magnet, infohash, pubDate: day(pubDay), size }, select: COLUMNS })
  }
  original = await allRows()
  database.deployBefore(NEXT_MIGRATION)
  migrated = await allRows()
})

afterAll(() => database?.drop())

describe('migração das entidades HTML', () => {
  it('converte os títulos e junta os que não têm infohash e ficaram iguais', () => {
    expect(migrated.map(({ id, title }) => [id, title])).toEqual([
      [1, '[Judas] Kashita Maryoku wa "Revo Barai" de Kyousei'],
      [2, "[AnoZu] I'll Cash & Go '"],
      [3, '"A" \'B\' <C> D & E… F – G'],
      [4, '&lt; &#39;'],
      [5, 'Tom & Jerry; "R&D" &#39 &naoexiste;'],
      [6, "[B] It's"],
      [7, "[B] It's"],
      [8, "[C] It's"],
      [11, "[D] '"],
      [12, '[D] &#39;'],
    ])
  })

  it('dá o mesmo título que o código', () => {
    const before = new Map(original.map((row) => [row.id, row]))
    for (const row of migrated) expect(row.title).toBe(decodeEntryTitle(before.get(row.id)!).title)
  })

  it('na junção, guarda o menor id, o maior tamanho e a data mais antiga', () => {
    expect(migrated.find(({ id }) => id === 8)).toMatchObject({ size: 30n, pubDate: day(1), magnet: 'magnet:?dn=8' })
  })

  it('guarda no backup as linhas com entidade e as que entraram numa junção', async () => {
    const backup = await backupRows()
    expect(backup).toEqual(original.filter(({ id }) => ![6].includes(id)))
  })

  it('mantém o título único entre linhas sem infohash', async () => {
    const data = { title: "[C] It's", magnet: 'magnet:?dn=x', pubDate: day(1) }
    await expect(prisma.torrent.create({ data, select: COLUMNS })).rejects.toMatchObject({ code: 'P2002' })
  })

  it('pode rodar de novo: não reconverte e corrige o que a versão antiga gravou no intervalo', async () => {
    const late = { title: '[E] &#39;', magnet: `magnet:?xt=urn:btih:${hashOf(99)}`, infohash: hashOf(99) }
    const { id } = await prisma.torrent.create({ data: { ...late, pubDate: day(1) }, select: COLUMNS })
    database.runFile(MIGRATION_FILE)
    const rows = await allRows()
    expect(rows.filter((row) => row.id !== id)).toEqual(migrated)
    expect(rows.find((row) => row.id === id)?.title).toBe("[E] '")
    await prisma.torrent.delete({ where: { id }, select: COLUMNS })
    await prisma.$executeRaw`DELETE FROM "Torrent_backup_entidades_20261230" WHERE id = ${id}`
  })

  it('o rollback devolve as linhas originais', async () => {
    database.runFile(ROLLBACK_FILE)
    expect(await allRows()).toEqual(original)
  })
})
