import { ConfigService } from '@nestjs/config'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { TorrentService } from '../shared/torrent.service'
import { XmlService } from '../shared/xml.service'
import { ExtractorRepository } from './extractor.repository'
import { NyaaService } from './nyaa.service'

const mockGet = jest.fn()
jest.mock('axios', () => ({
  __esModule: true,
  default: { create: () => ({ get: (...args: unknown[]) => mockGet(...args) }) },
}))

class FakeTorrentService {
  async magnetByLinkFile() {
    return 'magnet:?xt=1'
  }

  async magnetInfo() {
    return { infoHash: 'hash' }
  }
}

class FakeTagRepository {
  constructor(private readonly acceptedTag: string) {}

  async listTags() {
    return { accepted: [{ tag: this.acceptedTag }], verify: [] }
  }
}

function feedWith(sizeTag: string): string {
  return `<rss xmlns:nyaa="https://nyaa.si/xmlns/nyaa"><channel><item><title>Frieren - 01</title>
<link>https://nyaa.si/download/1.torrent</link><guid>https://nyaa.si/view/1</guid>
<pubDate>Fri, 29 Sep 2023 16:00:00 -0000</pubDate>${sizeTag}</item></channel></rss>`
}

function buildService(feed: string, acceptedTag = 'frieren') {
  mockGet.mockResolvedValue({ data: feed })
  return new NyaaService(
    new XmlService(new ConfigService()),
    new FakeTorrentService() as unknown as TorrentService,
    new FakeTagRepository(acceptedTag) as unknown as ExtractorRepository
  )
}

async function extractFirst(sizeTag: string, term: unknown, processAll = false) {
  const { value } = await buildService(feedWith(sizeTag)).extractor(term, processAll).next()
  return value
}

async function extractAll(feed: string, acceptedTag: string, term?: string) {
  const items = []
  for await (const item of buildService(feed, acceptedTag).extractor(term)) items.push(item)
  return items
}

describe('NyaaService.extractor', () => {
  it('reads the size the feed reports, in bytes', async () => {
    await expect(extractFirst('<nyaa:size>7.6 GiB</nyaa:size>', 'frieren')).resolves.toMatchObject({
      title: 'Frieren - 01',
      size: 8160437862,
    })
  })

  it('keeps the item with a null size when the feed omits it', async () => {
    await expect(extractFirst('', 'frieren')).resolves.toMatchObject({ title: 'Frieren - 01', size: null })
  })

  it('não marca termo quando o título já contém o termo', async () => {
    expect((await extractFirst('', 'FRIEREN')).term).toBeUndefined()
  })

  it.each([['sousou no'], [{ q: ' sousou no ' }]])('marca o termo %p quando o título não o contém', async (term) => {
    await expect(extractFirst('', term)).resolves.toMatchObject({ title: 'Frieren - 01', term: 'sousou no' })
    expect(mockGet).toHaveBeenLastCalledWith('/', { params: { page: 'rss', c: '1_0', q: 'sousou no' } })
  })

  it.each([[undefined], [''], ['  '], [{}], [{ page: '2' }], [{ q: undefined }], [{ q: ['a', 'b'] }]])(
    'nunca trata %p como termo',
    async (term) => {
      const item = await extractFirst('', term, true)
      expect(item.title).toBe('Frieren - 01')
      expect(item.term).toBeUndefined()
      expect(mockGet).toHaveBeenLastCalledWith('/', { params: { page: 'rss', c: '1_0', q: undefined } })
    }
  )
})

describe('NyaaService.extractor com entidades HTML no título', () => {
  // Real response of https://nyaa.si/?page=rss&c=1_0&q=Revo+Barai (2026-12-30), cut down to three items.
  const REAL_FEED = readFileSync(join(__dirname, '__fixtures__/nyaa-title-entities.xml'), 'utf-8')
  const REAL_TITLES = [
    '[Judas] Kashita Maryoku wa "Revo Barai" de Kyousei Choushuu (Magic Repo Man: Dumped by My Party, I’ll Cash In With a Cute Support Fairy to Become the Strongest!) - S01E12 [1080p][HEVC x265 10bit][Multi-Subs] (Weekly)',
    '[AnoZu] Magic Repo Man: Dumped by My Party, I\'ll Cash In with a Cute Support Fairy to Become the Strongest! S01E12 1080p CR WEB-DL AAC 2.0 H.264 (Magic Repo Man) | Kashita Maryoku wa "Revo Barai" de Kyousei Choushuu',
    '[SubsPlease] Kashita Maryoku wa Revo Barai de Kyousei Choushuu (01-12) (1080p) [Batch]',
  ]
  const titlesOf = async (feed: string) => (await extractAll(feed, 'kashita')).map(({ title }) => title)

  it('converte os títulos do feed real', async () => {
    await expect(titlesOf(REAL_FEED)).resolves.toEqual(REAL_TITLES)
  })

  it('converte também quando o feed vem escapado duas vezes', async () => {
    await expect(titlesOf(REAL_FEED.replaceAll('&#', '&amp;#'))).resolves.toEqual(REAL_TITLES)
  })

  it('compara o termo e as tags com o título já convertido', async () => {
    const [item] = await extractAll(REAL_FEED, '"revo barai"', 'wa "Revo Barai"')
    expect(item).toMatchObject({ title: REAL_TITLES[0], term: undefined })
  })
})
