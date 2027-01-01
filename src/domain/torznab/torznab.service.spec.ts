import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'

import { ScanJobService } from '../extractor/scan-job.service'
import { NyaaNameService } from '../nyaa-name/nyaa-name.service'
import { TorznabRepository } from './torznab.repository'
import { TorznabService } from './torznab.service'

const makeRepository = () => ({
  search: jest.fn().mockResolvedValue([]),
  count: jest.fn().mockResolvedValue(0),
})

const makeNyaaNames = (names: { name: string; seriesTitle: string }[] = []) => ({
  list: jest.fn().mockResolvedValue(names),
  releaseIds: jest.fn().mockResolvedValue([7]),
})

const makeConfigService = () => ({
  get: jest.fn().mockImplementation((_key: string, def: any) => def),
})

class FakeScanJobService {
  readonly scans: unknown[][] = []
  failure?: Error

  async enqueueScan(...args: unknown[]): Promise<void> {
    this.scans.push(args)
    if (this.failure) throw this.failure
  }
}

const buildModule = async (overrides: Record<string, any> = {}) => {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      TorznabService,
      { provide: TorznabRepository, useValue: overrides.repository ?? makeRepository() },
      { provide: ScanJobService, useValue: overrides.scanJobService ?? new FakeScanJobService() },
      { provide: NyaaNameService, useValue: overrides.nyaaNames ?? makeNyaaNames() },
      { provide: ConfigService, useValue: overrides.configService ?? makeConfigService() },
    ],
  }).compile()

  return {
    service: module.get(TorznabService),
    repository: module.get(TorznabRepository) as jest.Mocked<TorznabRepository>,
  }
}

describe('TorznabService', () => {
  describe('handle - caps', () => {
    it('retorna xml de caps com searching e categories', async () => {
      const { service } = await buildModule()
      const result = await service.handle({ t: 'caps' })

      expect(result).toContain('<caps>')
      expect(result).toContain('<limits max="100" default="50"')
      expect(result).toContain('<search available="yes" supportedParams="q"')
      expect(result).toContain('<tv-search available="yes" supportedParams="q,season,ep"')
      expect(result).toContain('<category id="5000" name="TV"')
      expect(result).toContain('<subcat id="5070" name="Anime"')
    })

    it('pede o título cru: sem a pontuação, a busca por texto não acha "Ansatsusha, Isekai"', async () => {
      const { service } = await buildModule()
      const xml = await service.handle({ t: 'caps' })

      expect(xml).toMatch(/<search [^>]*searchEngine="raw"/)
      expect(xml).toMatch(/<tv-search [^>]*searchEngine="raw"/)
    })

    it('não consulta o repositório para t=caps', async () => {
      const { service, repository } = await buildModule()
      await service.handle({ t: 'caps' })
      expect(repository.search).not.toHaveBeenCalled()
    })
  })

  describe('handle - Nome no Nyaa', () => {
    const fu = { name: 'Fu', seriesTitle: 'Foo' }

    it('busca e conta também os lançamentos com os nomes da série buscada', async () => {
      const nyaaNames = makeNyaaNames([fu, { name: 'Ba', seriesTitle: 'Bar' }])
      const { service, repository } = await buildModule({ nyaaNames })
      await service.handle({ q: 'Foo' })

      expect(nyaaNames.releaseIds).toHaveBeenCalledWith(['Fu'])
      expect(repository.search).toHaveBeenCalledWith({ term: 'Foo', releaseIds: [7], skip: 0, take: 50 })
      expect(repository.count).toHaveBeenCalledWith({ term: 'Foo', releaseIds: [7] })
    })

    it('não procura por nomes quando a série buscada não tem nenhum', async () => {
      const nyaaNames = makeNyaaNames([fu])
      const { service } = await buildModule({ nyaaNames })
      await service.handle({ q: 'Frieren' })
      await service.handle({})
      expect(nyaaNames.releaseIds).not.toHaveBeenCalled()
    })

    it.each([
      ['com Título ajustado', '[X] Fu 2 - 05', '[X] Foo S02E05 [Legenda EN]'],
      ['sem Título ajustado', '[X] Fu - 05', '[X] Foo - 05 [Legenda EN]'],
    ])('troca o nome no feed, %s', async (_case, title, expected) => {
      const repository = makeRepository()
      const row = {
        id: 1,
        title,
        magnet: 'magnet:?dn=a',
        pubDate: new Date(),
        size: null,
        languageMarker: 'Legenda EN',
      }
      repository.search.mockResolvedValue([row])
      const { service } = await buildModule({ repository, nyaaNames: makeNyaaNames([fu]) })
      const xml = await service.handle({})
      expect(/<item>\s*<title>(.*?)<\/title>/.exec(xml)?.[1]).toBe(expected)
    })
  })

  describe('handle - search', () => {
    it('usa search como default quando t ausente', async () => {
      const { service, repository } = await buildModule()
      await service.handle({})
      expect(repository.search).toHaveBeenCalled()
    })

    it('aplica limit default 50 e offset 0 quando não informados', async () => {
      const { service, repository } = await buildModule()
      await service.handle({ t: 'search', q: 'naruto' })
      expect(repository.search).toHaveBeenCalledWith({ term: 'naruto', skip: 0, take: 50 })
    })

    it('respeita offset e limit informados, limitando ao MAX_LIMIT', async () => {
      const { service, repository } = await buildModule()
      await service.handle({ t: 'tvsearch', q: 'naruto', offset: '20', limit: '500' })
      expect(repository.search).toHaveBeenCalledWith({ term: 'naruto', skip: 20, take: 100 })
    })

    it('remove sufixo de season do termo de busca', async () => {
      const { service, repository } = await buildModule()
      await service.handle({ t: 'search', q: 'One Piece S01 - 05' })
      expect(repository.search).toHaveBeenCalledWith({ term: 'One Piece', skip: 0, take: 50 })
    })

    it('inclui torznab:response com offset e total no xml', async () => {
      const repository = makeRepository()
      ;(repository.count as jest.Mock).mockResolvedValue(123)
      const { service } = await buildModule({ repository })

      const result = await service.handle({ t: 'search', q: 'naruto', offset: '20' })
      expect(result).toContain('<torznab:response offset="20" total="123"')
    })

    it('inclui torznab:attr para cada item retornado', async () => {
      const repository = makeRepository()
      ;(repository.search as jest.Mock).mockResolvedValue([
        { id: 1, title: 'Naruto - 01', magnet: 'magnet:?xt=urn:btih:abc', pubDate: new Date('2024-01-01T00:00:00Z') },
      ])
      const { service } = await buildModule({ repository })

      const result = await service.handle({ t: 'search', q: 'naruto' })
      expect(result).toContain('<title>Naruto - 01</title>')
      expect(result).toContain('name="category" value="5070"')
      expect(result).toContain('name="magneturl" value="magnet:?xt=urn:btih:abc"')
    })

    it('todo atributo tem valor: o Sonarr recusa o feed inteiro se um vier sozinho', async () => {
      const item = { id: 1, title: 'Foo - 01', magnet: 'magnet:?xt=urn:btih:abc', pubDate: new Date(), size: null }
      const repository = { search: jest.fn().mockResolvedValue([item]), count: jest.fn().mockResolvedValue(1) }
      const { service } = await buildModule({ repository })

      const xml = await service.handle({ t: 'search' })

      expect(xml).toContain('<guid isPermaLink="true">')
    })

    const searchWithSize = async (size: number | null) => {
      const repository = makeRepository()
      const item = { id: 1, title: 'Naruto - 01', magnet: 'magnet:?xt=1', pubDate: new Date('2024-01-01'), size }
      repository.search.mockResolvedValue([item])
      const { service } = await buildModule({ repository })
      return service.handle({ t: 'search', q: 'naruto' })
    }

    it('informa o tamanho real do lançamento em bytes', async () => {
      const result = await searchWithSize(8160437862)
      expect(result).toContain('<size>8160437862</size>')
      expect(result).toContain('length="8160437862"')
      expect(result).toContain('name="size" value="8160437862"')
    })

    it('omite o tamanho desconhecido e mantém o enclosure', async () => {
      const result = await searchWithSize(null)
      expect(result).not.toMatch(/<size>|name="size"|length=/)
      expect(result).toContain('<enclosure url="magnet:?xt=1"')
    })

    const searchWithMagnet = async (magnet: string) => {
      const repository = makeRepository()
      const item = { id: 1, title: 'Naruto - 01', magnet, pubDate: new Date('2024-01-01'), size: null }
      repository.search.mockResolvedValue([item])
      const { service } = await buildModule({ repository })
      return service.handle({ t: 'search', q: 'naruto' })
    }
    const HEX = 'c12fe1c06bba254a9dc9f519b335aa7c1367a88a'

    it.each([
      ['hex maiúsculo', HEX.toUpperCase()],
      ['base32', 'YEX6DQDLXISUVHOJ6UM3GNNKPQJWPKEK'],
    ])('informa o infohash em hex minúsculo a partir de btih em %s', async (_, btih) => {
      const xml = await searchWithMagnet(`magnet:?xt=urn:btih:${btih}&dn=a`)
      expect(xml).toContain(`<torznab:attr name="infohash" value="${HEX}"`)
    })

    it.each([
      ['ausente', 'magnet:?dn=a'],
      ['inválido', 'magnet:?xt=urn:btih:abc'],
    ])('btih %s: o item sai sem o atributo infohash', async (_, magnet) => {
      const xml = await searchWithMagnet(magnet)
      expect(xml).toContain('<title>Naruto - 01</title>')
      expect(xml).not.toContain('name="infohash"')
    })

    it('retorna xml sem items quando repositório retorna vazio', async () => {
      const { service } = await buildModule()
      const result = await service.handle({ t: 'search', q: 'inexistente' })
      expect(result).toContain('<rss')
      expect(result).not.toContain('<item>')
    })
  })

  describe('igual ao /rss', () => {
    const itemWith = (title: string, languageMarker: string | null) => ({
      id: 1,
      title,
      languageMarker,
      magnet: 'magnet:?xt=1',
      pubDate: new Date('2024-01-01'),
      size: null,
    })
    const searchItem = async (title: string, languageMarker: string | null, q?: string) => {
      const repository = makeRepository()
      repository.search.mockResolvedValue([itemWith(title, languageMarker)])
      const { service } = await buildModule({ repository })
      return service.handle({ t: 'search', q })
    }
    const tagsIn = (xml: string) => [...xml.matchAll(/<torznab:attr name="tag" value="([^"]*)"/g)].map(([, tag]) => tag)

    it.each([
      ['Legenda PT-BR', '<title>Foo - 12 [Legenda PT-BR]</title>', ['internal']],
      ['Dublado PT-BR', '<title>Foo - 12 [Dublado PT-BR]</title>', ['internal']],
      ['Legenda EN', '<title>Foo - 12 [Legenda EN]</title>', ['scene']],
      [null, '<title>Foo - 12</title>', []],
    ])('marcador %s: título e tags do item', async (marker, title, tags) => {
      const xml = await searchItem('Foo - 12', marker)
      expect(xml).toContain(title)
      expect(tagsIn(xml)).toEqual(tags)
    })

    it('sem termo, converte "2nd Season - 05" como o /rss', async () => {
      const xml = await searchItem('[X] Foo 2nd Season - 05 (1080p)', 'Legenda EN')
      expect(xml).toContain('<title>[X] Foo  - 2x05 (1080p) [Legenda EN]</title>')
    })

    it.each([['Hanma Baki Son of Ogre'], ['Hanma Baki Son of Ogre S02']])(
      'na busca por "%s", entrega o Título ajustado com o Marcador',
      async (q) => {
        const xml = await searchItem('[Erai-raws] Hanma Baki - Son of Ogre 2 - 01 ~ 27 [1080p]', 'Legenda PT-BR', q)
        expect(xml).toContain('<title>[Erai-raws] Hanma Baki - Son of Ogre S02E01-E27 [1080p] [Legenda PT-BR]</title>')
      }
    )

    it.each([
      [{ t: 'search', q: 'One Piece S01 - 05' }, 'One Piece'],
      [{ t: 'search', q: 'One Piece', offset: '0' }, 'One Piece'],
      [{ t: 'tvsearch', q: 'One Piece', season: '1', ep: '5' }, 'One Piece'],
    ])('%j dispara a busca por termo', async (query, term) => {
      const scanJobService = new FakeScanJobService()
      const { service, repository } = await buildModule({ scanJobService })
      await service.handle(query)
      expect(scanJobService.scans).toEqual([[term, { scanAllItems: true }]])
      expect(repository.search).toHaveBeenCalledWith({ term, skip: 0, take: 50 })
    })

    it.each([
      [{ t: 'caps', q: 'One Piece' }],
      [{ t: 'search' }],
      [{ t: 'search', q: ' ' }],
      [{ t: 'tvsearch', season: '1', ep: '5' }],
      [{ t: 'search', q: 'One Piece', offset: '100' }],
    ])('%j não dispara a busca por termo', async (query) => {
      const scanJobService = new FakeScanJobService()
      const { service } = await buildModule({ scanJobService })
      await expect(service.handle(query)).resolves.toContain('<')
      expect(scanJobService.scans).toEqual([])
    })

    it('tvsearch sem q devolve os últimos', async () => {
      const { service, repository } = await buildModule()
      await service.handle({ t: 'tvsearch', season: '1', ep: '5' })
      expect(repository.search).toHaveBeenCalledWith({ term: undefined, skip: 0, take: 50 })
    })

    it('responde mesmo quando o enqueue falha', async () => {
      const scanJobService = new FakeScanJobService()
      scanJobService.failure = new Error('redis down')
      const repository = makeRepository()
      repository.search.mockResolvedValue([itemWith('Foo - 12', 'Legenda EN')])
      const { service } = await buildModule({ repository, scanJobService })
      await expect(service.handle({ q: 'foo' })).resolves.toContain('Foo - 12 [Legenda EN]')
    })
  })

  describe('registro do pedido', () => {
    const item = { id: 1, title: 'Foo - 01', magnet: 'magnet:?dn=a', pubDate: new Date(), size: null }
    let log: jest.SpyInstance
    let error: jest.SpyInstance

    beforeEach(() => {
      log = jest.spyOn(Logger.prototype, 'log').mockImplementation()
      error = jest.spyOn(Logger.prototype, 'error').mockImplementation()
    })
    afterEach(() => jest.restoreAllMocks())

    const buildQuietModule = async (overrides: Record<string, unknown> = {}) => {
      const built = await buildModule(overrides)
      // Nest logs its own start
      log.mockClear()
      return built
    }

    it('uma busca gera um registro com os campos, sem a apikey', async () => {
      const repository = makeRepository()
      repository.search.mockResolvedValue([item, item])
      repository.count.mockResolvedValue(63)
      const { service } = await buildQuietModule({ repository })
      const query = { t: 'tvsearch', q: 'Foo', season: '1', ep: '6', offset: '20', limit: '500', apikey: 'segredo' }

      await service.handle(query)

      expect(log.mock.calls).toEqual([
        [
          {
            msg: 'torznab request',
            t: 'tvsearch',
            q: 'Foo',
            season: '1',
            ep: '6',
            offset: 20,
            limit: 100,
            items: 2,
            total: 63,
            durationMs: expect.any(Number),
          },
        ],
      ])
      expect(error).not.toHaveBeenCalled()
    })

    it('caps também gera um registro, sem itens nem total', async () => {
      const { service } = await buildQuietModule()
      await service.handle({ t: 'caps' })
      expect(log.mock.calls).toEqual([
        [expect.objectContaining({ t: 'caps', q: null, season: null, ep: null, items: null, total: null })],
      ])
    })

    it('um pedido que falha gera um registro de erro e continua falhando', async () => {
      const repository = makeRepository()
      repository.search.mockRejectedValue(new Error('database down'))
      const { service } = await buildQuietModule({ repository })

      await expect(service.handle({ t: 'search', q: 'Foo', offset: '100' })).rejects.toThrow('database down')

      expect(log).not.toHaveBeenCalled()
      expect(error.mock.calls).toEqual([
        [
          {
            msg: 'torznab request failed',
            t: 'search',
            q: 'Foo',
            season: null,
            ep: null,
            offset: 100,
            limit: 50,
            items: null,
            total: null,
            durationMs: expect.any(Number),
            error: 'database down',
          },
        ],
      ])
    })
  })
})
