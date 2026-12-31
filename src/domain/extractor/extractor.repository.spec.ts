import { PrismaService } from '../../infra/database/prisma.service'
import { ExtractedItem, ExtractorRepository } from './extractor.repository'

interface Row {
  id: number
  title: string
  magnet: string
  infohash: string | null
  pubDate: Date
  size: bigint | null
  languageMarker: string | null
  searchTerm: string | null
}

/** In-memory Torrent table; the same rules run against a real Postgres in tests/release-identity.spec.ts. */
class FakePrisma {
  rows: Row[] = []
  failure?: Error

  readonly torrent = {
    findFirst: async ({ where }: { where: Partial<Row> }) =>
      this.rows.find((row) => Object.entries(where).every(([key, value]) => row[key as keyof Row] === value)) ?? null,
    create: async ({ data }: { data: Omit<Row, 'id'> }) => {
      if (this.failure) throw this.failure
      this.rows = [...this.rows, { id: this.rows.length + 1, ...data }]
    },
    update: async ({ where, data }: { where: { id: number }; data: Partial<Row> }) => {
      this.rows = this.rows.map((row) => (row.id === where.id ? { ...row, ...data } : row))
    },
  }

  $executeRaw = async () => 0
  $transaction = async (run: (tx: this) => Promise<void>) => run(this)
}

const MAGNET = `magnet:?xt=urn:btih:${'a'.repeat(40)}`
const ITEM: ExtractedItem = {
  title: '[A] Sousou - 01',
  link: MAGNET,
  date: new Date('2026-12-26T00:00:00Z'),
  languageMarker: 'Legenda PT-BR',
}

async function saveAll(...items: ExtractedItem[]): Promise<Row[]> {
  const prisma = new FakePrisma()
  const repository = new ExtractorRepository(prisma as unknown as PrismaService)
  for (const item of items) await repository.save(item)
  return prisma.rows
}

describe('ExtractorRepository.save', () => {
  it('grava um Lançamento novo com infohash e título sem espaço nas pontas', async () => {
    expect(await saveAll({ ...ITEM, title: ' [A] Sousou - 01 ', size: 900 })).toEqual([
      {
        id: 1,
        title: ITEM.title,
        magnet: MAGNET,
        infohash: 'a'.repeat(40),
        pubDate: ITEM.date,
        size: 900n,
        languageMarker: 'Legenda PT-BR',
        searchTerm: null,
      },
    ])
  })

  it.each([
    ['com infohash', MAGNET],
    ['sem infohash', 'magnet:?dn=a'],
  ])('%s: visto de novo, sobe o Marcador de idioma e nunca desce', async (_, link) => {
    const english: ExtractedItem = { ...ITEM, link, languageMarker: 'Legenda EN' }
    const portuguese: ExtractedItem = { ...ITEM, link }
    expect(await saveAll(english, portuguese)).toEqual([expect.objectContaining({ languageMarker: 'Legenda PT-BR' })])
    expect(await saveAll(portuguese, english)).toEqual([expect.objectContaining({ languageMarker: 'Legenda PT-BR' })])
  })

  it.each([
    ['Varredura depois Busca', [ITEM, { ...ITEM, term: 'Frieren' }]],
    ['Busca depois Varredura', [{ ...ITEM, term: 'Frieren' }, ITEM]],
  ])('%s: uma linha só, com o título original e o termo na coluna', async (_, items) => {
    expect(await saveAll(...items)).toEqual([expect.objectContaining({ title: ITEM.title, searchTerm: 'Frieren' })])
  })

  it('guarda dois torrents diferentes com o mesmo título', async () => {
    const other = `magnet:?xt=urn:btih:${'b'.repeat(40)}`
    expect(await saveAll(ITEM, { ...ITEM, link: other })).toHaveLength(2)
  })

  it('sem infohash, identifica pelo título e só atualiza o tamanho', async () => {
    const item = { ...ITEM, link: 'magnet:?dn=a' }
    const rows = await saveAll(item, { ...item, link: 'magnet:?dn=b&tr=x', size: 900 })
    expect(rows).toEqual([expect.objectContaining({ infohash: null, magnet: 'magnet:?dn=a', size: 900n })])
  })

  it('sem infohash, guarda o termo e não o apaga quando visto de novo sem ele', async () => {
    const item = { ...ITEM, link: 'magnet:?dn=a' }
    const rows = await saveAll(item, { ...item, term: 'Frieren' }, item)
    expect(rows).toEqual([expect.objectContaining({ title: ITEM.title, searchTerm: 'Frieren' })])
  })

  it('propaga a falha do banco em vez de engolir', async () => {
    const prisma = new FakePrisma()
    prisma.failure = new Error('db down')
    await expect(new ExtractorRepository(prisma as unknown as PrismaService).save(ITEM)).rejects.toThrow('db down')
  })
})
