import { ConfigService } from '@nestjs/config'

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
  async listTags() {
    return { accepted: [{ tag: 'frieren' }], verify: [] }
  }
}

function feedWith(sizeTag: string): string {
  return `<rss xmlns:nyaa="https://nyaa.si/xmlns/nyaa"><channel><item><title>Frieren - 01</title>
<link>https://nyaa.si/download/1.torrent</link><guid>https://nyaa.si/view/1</guid>
<pubDate>Fri, 29 Sep 2023 16:00:00 -0000</pubDate>${sizeTag}</item></channel></rss>`
}

async function extractFirst(sizeTag: string, term: unknown, processAll = false) {
  mockGet.mockResolvedValue({ data: feedWith(sizeTag) })
  const service = new NyaaService(
    new XmlService(new ConfigService()),
    new FakeTorrentService() as unknown as TorrentService,
    new FakeTagRepository() as unknown as ExtractorRepository
  )
  const { value } = await service.extractor(term, processAll).next()
  return value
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
