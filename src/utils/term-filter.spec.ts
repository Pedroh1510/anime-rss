import { ConfigService } from '@nestjs/config'

import { RssRepository } from '../domain/rss/rss.repository'
import { RssService } from '../domain/rss/rss.service'
import { XmlService } from '../domain/shared/xml.service'
import { TorznabRepository } from '../domain/torznab/torznab.repository'
import { TorznabService } from '../domain/torznab/torznab.service'
import { PrismaService } from '../infra/database/prisma.service'
import { matchesTerm } from './term-filter'

type Contains = { contains: string }
type Where = { OR: { title?: Contains; searchTerm?: Contains }[] }

const ROW = {
  id: 1,
  title: '[ToonsHub] Chuhai Lips Canned Flavor S01E02 1080p',
  searchTerm: 'Chuhai Lips: Canned Flavor' as string | null,
  magnet: 'magnet:?dn=a',
  pubDate: new Date('2026-12-31T00:00:00Z'),
  size: null,
  languageMarker: 'Legenda EN',
}
const OTHER = { ...ROW, id: 2, title: '[B] Bleach - 01', searchTerm: null }

/** In-memory Torrent table that answers the case-insensitive OR of matchesTerm. */
class FakePrisma {
  private rows(where?: Where) {
    const includes = (value: string | null, filter?: Contains) =>
      Boolean(filter && value?.toLowerCase().includes(filter.contains.toLowerCase()))
    const isMatch = (row: typeof ROW) =>
      where!.OR.some((part) => includes(row.title, part.title) || includes(row.searchTerm, part.searchTerm))
    return [ROW, OTHER].filter((row) => !where || isMatch(row))
  }

  readonly torrent = {
    findMany: async ({ where }: { where?: Where }) => this.rows(where),
    count: async ({ where }: { where?: Where }) => this.rows(where).length,
  }
}

class FakeScanJobService {
  enqueueScan = async () => undefined
}

class FakeTorrentService {
  magnetInfo = async () => 'hash'
}

const TITLE_IN_XML = `<title>${ROW.title} [Legenda EN]</title>`

describe('matchesTerm', () => {
  it('procura no título ou no termo de busca, sem diferença de maiúscula', () => {
    expect(matchesTerm('foo')).toEqual({
      OR: [
        { title: { contains: 'foo', mode: 'insensitive' } },
        { searchTerm: { contains: 'foo', mode: 'insensitive' } },
      ],
    })
  })

  it.each([[undefined], ['']])('não filtra com termo %p', (term) => {
    expect(matchesTerm(term)).toBeUndefined()
  })
})

describe('busca pelo termo guardado na coluna', () => {
  const prisma = new FakePrisma() as unknown as PrismaService
  const scan = new FakeScanJobService() as any
  const nyaaNames = { list: async () => [] } as any
  const config = new ConfigService()

  it.each([['chuhai lips: canned flavor'], ['Chuhai Lips Canned']])(
    'Torznab acha por "%s" e manda o título original com o Marcador',
    async (q) => {
      const service = new TorznabService(new TorznabRepository(prisma), scan, nyaaNames, config)
      const xml = await service.handle({ t: 'tvsearch', q })
      expect(xml).toContain(TITLE_IN_XML)
      expect(xml).toContain('total="1"')
      expect(xml).not.toContain('Lips: Canned')
    }
  )

  it('/rss acha pelo termo e manda o título original com o Marcador', async () => {
    const torrent = new FakeTorrentService() as any
    const service = new RssService(new XmlService(config), torrent, scan, new RssRepository(prisma), config)
    const xml = await service.listAsXml({ term: 'chuhai lips: canned flavor' })
    expect(xml).toContain(TITLE_IN_XML)
    expect(xml).not.toContain('Bleach')
    expect(xml).not.toContain('Lips: Canned')
  })
})
