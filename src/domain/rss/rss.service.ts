import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { seriesTerm, withSeasonEpisode } from '../../utils/feed-title'
import { titleWithMarker } from '../../utils/language-marker'
import { ScanJobService } from '../extractor/scan-job.service'
import { TorrentService } from '../shared/torrent.service'
import { XmlService } from '../shared/xml.service'
import { RssRepository } from './rss.repository'

@Injectable()
export class RssService {
  private readonly logger = new Logger(RssService.name)

  constructor(
    private readonly xmlService: XmlService,
    private readonly torrentService: TorrentService,
    private readonly scanJobService: ScanJobService,
    private readonly repository: RssRepository,
    private readonly config: ConfigService
  ) {}

  async list(data: {
    term?: string
    t?: string
    q?: string
    scanAllItems?: string | boolean
    isScan?: string | boolean
  }) {
    const { scanAllItems = true, isScan = true } = data
    const term = seriesTerm(data.q ?? data.term)

    this.logger.log(`List -> with term ${term}`)

    if (term && (isScan === 'true' || isScan === true)) {
      try {
        await this.scanJobService.enqueueScan(term, { scanAllItems: scanAllItems === 'true' || scanAllItems === true })
      } catch (error) {
        this.logger.warn(`enqueueScan failed: ${(error as Error)?.message}`)
      }
    }

    const response = await this.repository.list({ term, limit: term ? undefined : 100 })
    return this.buildItems(response)
  }

  async listAsXml(data: {
    term?: string
    t?: string
    q?: string
    scanAllItems?: string | boolean
    isScan?: string | boolean
  }) {
    const items = await this.list(data)
    return this.xmlService.buildToRss({ items: items.map((item) => ({ ...item, title: titleWithMarker(item) })) })
  }

  async listAll() {
    return this.repository.listAll()
  }

  async count() {
    return { total: await this.repository.count() }
  }

  /**
   * Adds a manual item to the feed. The magnet goes through the same parser
   * buildItems uses, because an unparseable magnet would be dropped from the
   * feed silently.
   * @example await rssService.create({ title: 'Frieren - 01', magnet: 'magnet:?xt=urn:btih:...' })
   */
  async create({ title, magnet }: { title: string; magnet: string }) {
    await this.torrentService.magnetInfo(magnet).catch(() => {
      throw new BadRequestException(`Invalid magnet link: ${magnet}`)
    })
    return this.repository.create({ title, magnet, pubDate: new Date() })
  }

  private async buildItems(response: any[]) {
    const host = this.config.get('host', 'localhost')
    const port = this.config.get('port', 3033)
    const results = await Promise.allSettled(
      response.map(async (item) => ({
        ...item,
        page: `http://${host}:${port}/${item.id}`,
        id: await this.torrentService.magnetInfo(item.magnet),
        title: withSeasonEpisode(item.title),
      }))
    )

    const items = []
    for (const result of results) {
      if (result.status === 'fulfilled') {
        items.push(result.value)
      } else {
        this.logger.warn(`buildItems error: ${(result.reason as Error)?.message}`)
      }
    }
    return items
  }
}
