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

async function extractFirst(sizeTag: string) {
  mockGet.mockResolvedValue({ data: feedWith(sizeTag) })
  const service = new NyaaService(
    new XmlService(new ConfigService()),
    new FakeTorrentService() as unknown as TorrentService,
    new FakeTagRepository() as unknown as ExtractorRepository
  )
  const { value } = await service.extractor('frieren').next()
  return value
}

describe('NyaaService.extractor', () => {
  it('reads the size the feed reports, in bytes', async () => {
    await expect(extractFirst('<nyaa:size>7.6 GiB</nyaa:size>')).resolves.toMatchObject({
      title: 'Frieren - 01',
      size: 8160437862,
    })
  })

  it('keeps the item with a null size when the feed omits it', async () => {
    await expect(extractFirst('')).resolves.toMatchObject({ title: 'Frieren - 01', size: null })
  })
})
