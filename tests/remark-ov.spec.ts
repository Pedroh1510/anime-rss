import { runRemark } from '../src/scripts/remark-ov/run'
import { createThrowawayDatabase } from './helpers/throwaway-database'

// [title, stored marker, marker after]; ToonsHub is one of the groups the migrations create.
const ROWS: [string, string | null, string | null][] = [
  ['[ToonsHub] Foo - 01 OV', 'Legenda EN', null],
  ['[ToonsHub] Foo - 02 OV (English-Sub)', 'Legenda EN', null],
  ['[ToonsHub] Foo - 03 OV Lusa', 'Legenda EN', 'Legenda PT-BR'],
  ['[ToonsHub] Foo - 04 OV (MSubs)', 'Legenda EN', 'Legenda EN'],
  ['[ToonsHub] Foo - 05', 'Legenda EN', 'Legenda EN'],
  ['[X] Foo - 06 OV', 'Legenda PT-BR', 'Legenda PT-BR'],
  ['[X] Foo - 07 OV', null, null],
]

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>
let prisma: typeof database.prisma

const allRows = () => prisma.torrent.findMany({ orderBy: { id: 'asc' } })

beforeAll(async () => {
  database = await createThrowawayDatabase('remark_ov')
  prisma = database.prisma
  database.deployAll()
  await prisma.acceptedTags.create({ data: { tag: 'Lusa' } })
  await prisma.torrent.createMany({
    data: ROWS.map(([title, languageMarker], index) => ({
      title,
      languageMarker,
      magnet: `magnet:?dn=${index}`,
      infohash: index.toString(16).padStart(40, '0'),
      pubDate: new Date(Date.UTC(2026, 0, 1)),
      size: 10n,
      searchTerm: 'Foo',
    })),
  })
}, 60_000)

afterAll(() => database?.drop())

// The steps run in order against the same database.
describe('remarcação dos lançamentos "OV"', () => {
  it('a simulação imprime o que mudaria e não grava', async () => {
    const original = await allRows()
    const report = await runRemark({ prisma, isApply: false })
    expect(report).toContain('dry-run')
    expect(report).toContain('Mudaram: 3')
    expect(report).toContain('Legenda EN → sem marcador: 2')
    expect(report).toContain('Legenda EN → Legenda PT-BR: 1')
    expect(report).toContain(ROWS[1][0])
    expect(await allRows()).toEqual(original)
  })

  it('grava só a coluna languageMarker, sem apagar linhas', async () => {
    const original = await allRows()
    const report = await runRemark({ prisma, isApply: true })
    expect(report).toContain('GRAVADO')
    expect(report).toContain('Mudaram: 3')
    expect(await allRows()).toEqual(original.map((row, index) => ({ ...row, languageMarker: ROWS[index][2] })))
  })

  it('pode rodar de novo: nada mais muda', async () => {
    expect(await runRemark({ prisma, isApply: true })).toContain('Mudaram: 0')
  })
})
