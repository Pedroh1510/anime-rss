import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import request from 'supertest'

import { applyGlobalPipes } from '../src/app.setup'
import { ScanJobService } from '../src/domain/extractor/scan-job.service'
import { NyaaNameController } from '../src/domain/nyaa-name/nyaa-name.controller'
import { NyaaNameRepository } from '../src/domain/nyaa-name/nyaa-name.repository'
import { NyaaNameService } from '../src/domain/nyaa-name/nyaa-name.service'
import { TorznabController } from '../src/domain/torznab/torznab.controller'
import { TorznabRepository } from '../src/domain/torznab/torznab.repository'
import { TorznabService } from '../src/domain/torznab/torznab.service'
import { PrismaService } from '../src/infra/database/prisma.service'
import { createThrowawayDatabase } from './helpers/throwaway-database'

const MIGRATION = '20270101190000_nyaa_names'
const HITOZUMA = 'Hitozuma no Kuchibiru wa Kan Chuuhai no Aji ga Shite'
const CHUHAI = { tvdbId: 460217, seriesTitle: 'Chuhai Lips: Canned Flavor of Married Women' }
const PATH = '/adm/nyaa-names'

const TITLES = [
  `[WF] ${HITOZUMA} - 01 [1080p][PT-BR]`,
  'Hitozuma.no.Kuchibiru.wa.Kan.Chûuhai.no.Aji.ga.Shite.S01E05.1080p',
  `[WF] ${HITOZUMA} 2 - 01 ~ 12 [1080p]`,
  '[ToonsHub] Chuhai Lips: Canned Flavor of Married Women S01E03 1080p',
  '[X] Hitozuma no Kuchibiru - 01',
  '[X] Foobar - 01',
  '[X] Pokémon Ação - 01',
]

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>
let app: INestApplication

const http = () => request(app.getHttpServer())
const create = (body: object) => http().post(PATH).send(body)
const titlesOf = (xml: string) => [...xml.matchAll(/<item>\s*<title>(.*?)<\/title>/g)].map((match) => match[1])
const torznab = async (query: Record<string, string>) => {
  const { text } = await http().get('/torznab').query(query).expect(200)
  return { titles: titlesOf(text), total: Number(/total="(\d+)"/.exec(text)?.[1]) }
}

beforeAll(async () => {
  database = await createThrowawayDatabase('nyaa_names')
  database.deployBefore(MIGRATION)
  await database.prisma.torrent.createMany({
    data: TITLES.map((title, index) => ({
      title,
      magnet: `magnet:?dn=${index}`,
      pubDate: new Date(2026, 0, index + 1),
    })),
  })
  database.deployAll()

  const module = await Test.createTestingModule({
    controllers: [NyaaNameController, TorznabController],
    providers: [
      NyaaNameService,
      NyaaNameRepository,
      TorznabService,
      TorznabRepository,
      { provide: PrismaService, useValue: database.prisma },
      // Never reaches a Fonte.
      { provide: ScanJobService, useValue: { enqueueScan: async () => undefined } },
      { provide: ConfigService, useValue: { get: (_key: string, fallback: unknown) => fallback } },
    ],
  }).compile()
  app = module.createNestApplication()
  applyGlobalPipes(app)
  await app.init()
})

afterAll(async () => {
  await app?.close()
  await database?.drop()
})

beforeEach(() => database.prisma.nyaaName.deleteMany())

describe('migração', () => {
  it('só cria a tabela, e os lançamentos continuam iguais', async () => {
    const rows = await database.prisma.torrent.findMany({ orderBy: { id: 'asc' } })
    expect(rows.map(({ title }) => title)).toEqual(TITLES)
  })
})

describe('API de Nomes no Nyaa', () => {
  it('cria, lista por série e apaga', async () => {
    const { body: created } = await create({ name: `  ${HITOZUMA} `, ...CHUHAI }).expect(201)
    expect(created).toEqual({ id: expect.any(Number), name: HITOZUMA, ...CHUHAI })
    const { body: other } = await create({ name: 'Fu', tvdbId: 2, seriesTitle: 'Foo' }).expect(201)

    await http().get(PATH).expect(200, [created, other])
    await http().get(`${PATH}?tvdbId=${CHUHAI.tvdbId}`).expect(200, [created])
    await http().get(`${PATH}?tvdbId=999`).expect(200, [])

    await http().delete(`${PATH}/${created.id}`).expect(204)
    await http().get(PATH).expect(200, [other])
  })

  it('aceita vários nomes por série', async () => {
    await create({ name: 'Um', ...CHUHAI }).expect(201)
    await create({ name: 'Dois', ...CHUHAI }).expect(201)
  })

  it('409 quando o nome já existe, mesmo com outra escrita, e diz de qual série ele é', async () => {
    await create({ name: 'Ação: Total', ...CHUHAI }).expect(201)
    const { body } = await create({ name: 'ACAO total!', tvdbId: 2, seriesTitle: 'Foo' }).expect(409)
    expect(body.message).toContain(CHUHAI.seriesTitle)
  })

  it('404 ao apagar o que não existe', () => http().delete(`${PATH}/999999`).expect(404))

  it.each([
    ['sem nome', { ...CHUHAI }],
    ['nome vazio', { name: '  ', ...CHUHAI }],
    ['nome só com pontuação', { name: '!? []', ...CHUHAI }],
    ['nome que não é texto', { name: { a: 1 }, ...CHUHAI }],
    ['nome longo demais', { name: 'a'.repeat(501), ...CHUHAI }],
    ['caractere nulo', { name: 'a\u0000b', ...CHUHAI }],
    ['sem tvdbId', { name: 'Foo', seriesTitle: 'Foo' }],
    ['tvdbId zero', { name: 'Foo', tvdbId: 0, seriesTitle: 'Foo' }],
    ['tvdbId maior que a coluna', { name: 'Foo', tvdbId: 2 ** 31, seriesTitle: 'Foo' }],
    ['sem nome do Sonarr', { name: 'Foo', tvdbId: 1 }],
    ['nome do Sonarr só com pontuação', { name: 'Foo', tvdbId: 1, seriesTitle: '-' }],
  ])('400 ao criar: %s', (_case, body) => create(body).expect(400))

  it.each(['?tvdbId=abc', '?tvdbId=', '/preview', '/preview?name=', '/preview?name=!!', '/preview?name=a&name=b'])(
    '400 em GET %s',
    (suffix) => http().get(`${PATH}${suffix}`).expect(400)
  )

  it.each(['abc', '0', '2147483648'])('400 ao apagar o id %s', (id) => http().delete(`${PATH}/${id}`).expect(400))
})

describe('prévia', () => {
  const preview = async (name: string) => (await http().get(`${PATH}/preview`).query({ name }).expect(200)).body

  it('conta os lançamentos e mostra os mais novos, sem salvar', async () => {
    expect(await preview(HITOZUMA.toUpperCase())).toEqual({ total: 3, examples: [TITLES[2], TITLES[1], TITLES[0]] })
    expect(await database.prisma.nyaaName.count()).toBe(0)
  })

  it('compara sem acento e não casa dentro de outra palavra', async () => {
    expect(await preview('pokemon acao')).toEqual({ total: 1, examples: [TITLES[6]] })
    expect(await preview('Foo')).toEqual({ total: 0, examples: [] })
  })

  it('limita os exemplos, mas conta todos', async () => {
    const extras = Array.from({ length: 12 }, (_, index) => ({
      title: `[X] Muitos - ${index}`,
      magnet: `magnet:?dn=muitos${index}`,
      pubDate: new Date(),
    }))
    await database.prisma.torrent.createMany({ data: extras })
    const { total, examples } = await preview('muitos')
    expect(total).toBe(12)
    expect(examples).toHaveLength(10)
    await database.prisma.torrent.deleteMany({ where: { title: { startsWith: '[X] Muitos' } } })
  })
})

describe('Torznab', () => {
  const ADJUSTED = [
    `[WF] ${CHUHAI.seriesTitle} S02E01-E12 [1080p]`,
    `${CHUHAI.seriesTitle}.S01E05.1080p`,
    `[WF] ${CHUHAI.seriesTitle} - 01 [1080p][PT-BR]`,
  ]

  it('sem Nome no Nyaa, a busca só acha o título com o nome do Sonarr', async () => {
    expect(await torznab({ q: CHUHAI.seriesTitle })).toEqual({ titles: [TITLES[3]], total: 1 })
  })

  it.each([
    ['série e temporada', { t: 'tvsearch', q: CHUHAI.seriesTitle, season: '1', ep: '3' }],
    ['série com S01E03', { q: `${CHUHAI.seriesTitle} S01E03` }],
  ])('a busca por %s também traz os lançamentos com o Nome no Nyaa, já trocado', async (_case, query) => {
    await create({ name: HITOZUMA, ...CHUHAI }).expect(201)
    expect(await torznab(query)).toEqual({ titles: [TITLES[3], ...ADJUSTED], total: 4 })
  })

  it('a busca com número de episódio absoluto também traz', async () => {
    await create({ name: HITOZUMA, ...CHUHAI }).expect(201)
    expect(await torznab({ q: `${CHUHAI.seriesTitle} 03` })).toEqual({ titles: ADJUSTED, total: 3 })
  })

  it('pagina sobre o conjunto ampliado', async () => {
    await create({ name: HITOZUMA, ...CHUHAI }).expect(201)
    const page = await torznab({ q: CHUHAI.seriesTitle, offset: '1', limit: '2' })
    expect(page).toEqual({ titles: ADJUSTED.slice(0, 2), total: 4 })
  })

  it('o feed sem termo entrega o nome do Sonarr, e o banco guarda o original', async () => {
    await create({ name: HITOZUMA, ...CHUHAI }).expect(201)
    const { titles } = await torznab({})
    expect(titles).toEqual([TITLES[6], TITLES[5], TITLES[4], TITLES[3], ...ADJUSTED])
    expect(await database.prisma.torrent.count({ where: { title: { contains: 'Hitozuma' } } })).toBe(4)
  })
})
