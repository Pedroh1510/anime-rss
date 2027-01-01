import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import XMLBuilder from 'fast-xml-builder'

import { DateFormatter } from '../../utils/date-formatter'
import { adjustedTitle, seriesTerm } from '../../utils/feed-title'
import { LanguageMarker, parseLanguageMarker, titleWithMarker } from '../../utils/language-marker'
import { infohashOf } from '../../utils/release-identity'
import { ScanJobService } from '../extractor/scan-job.service'
import { CATEGORY_ANIME, CATEGORY_TV, DEFAULT_LIMIT, FAKE_PEERS, FAKE_SEEDERS, MAX_LIMIT } from './torznab.constants'
import { TorznabRepository } from './torznab.repository'
import { TorznabAnswer, TorznabQuery, TorrentRecord } from './torznab.types'

// Sonarr saves the torrent's original name with the imported file, without the marker of the title; only the indexer
// flag stays. Without it, an English file looks worse than any Legenda EN release and is downloaded in a loop.
const INDEXER_FLAG: Record<LanguageMarker, string> = {
  'Legenda PT-BR': 'internal',
  'Dublado PT-BR': 'internal',
  'Legenda EN': 'scene',
}

interface ResultsPage {
  items: TorrentRecord[]
  total: number
  offset: number
  term?: string
}

interface FeedItem {
  item: TorrentRecord
  host: string
  port: number
  term?: string
}

@Injectable()
export class TorznabService {
  private readonly logger = new Logger(TorznabService.name)

  constructor(
    private readonly repository: TorznabRepository,
    private readonly scanJobService: ScanJobService,
    private readonly config: ConfigService
  ) {}

  /** Answers one Torznab request and logs it, whether it works or fails. */
  async handle(query: TorznabQuery): Promise<string> {
    const startedAt = performance.now()
    // Field by field: the query also brings the apikey, which must not reach the log.
    const request = {
      t: query.t ?? 'search',
      q: query.q ?? null,
      season: query.season ?? null,
      ep: query.ep ?? null,
      offset: this.resolveOffset(query.offset),
      limit: this.resolveLimit(query.limit),
    }
    const elapsedMs = () => Math.round(performance.now() - startedAt)

    try {
      const { xml, items, total } = request.t === 'caps' ? this.caps() : await this.search(query)
      this.logger.log({ msg: 'torznab request', ...request, items, total, durationMs: elapsedMs() })
      return xml
    } catch (error) {
      const failure = { items: null, total: null, durationMs: elapsedMs(), error: (error as Error)?.message }
      this.logger.error({ msg: 'torznab request failed', ...request, ...failure })
      throw error
    }
  }

  private caps(): TorznabAnswer {
    return { xml: this.buildCaps(), items: null, total: null }
  }

  private async search(query: TorznabQuery): Promise<TorznabAnswer> {
    const term = seriesTerm(query.q)
    const take = this.resolveLimit(query.limit)
    const skip = this.resolveOffset(query.offset)

    // Sonarr pages through the results; only the first page is a new search.
    if (term && skip === 0) await this.enqueueScan(term)

    const [items, total] = await Promise.all([
      this.repository.search({ term, skip, take }),
      this.repository.count({ term }),
    ])

    return { xml: this.buildResultsXml({ items, total, offset: skip, term }), items: items.length, total }
  }

  private async enqueueScan(term: string): Promise<void> {
    try {
      await this.scanJobService.enqueueScan(term, { scanAllItems: true })
    } catch (error) {
      this.logger.warn(`enqueueScan failed: ${(error as Error)?.message}`)
    }
  }

  private resolveLimit(limit?: string): number {
    const parsed = Number(limit)
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT
    return Math.min(parsed, MAX_LIMIT)
  }

  private resolveOffset(offset?: string): number {
    const parsed = Number(offset)
    if (!Number.isFinite(parsed) || parsed < 0) return 0
    return parsed
  }

  private buildCaps(): string {
    const builder = new XMLBuilder({ ignoreAttributes: false, format: true })
    return builder.build({
      caps: {
        server: { '@_version': '1.0', '@_title': 'anime-rss' },
        limits: { '@_max': MAX_LIMIT, '@_default': DEFAULT_LIMIT },
        searching: {
          // raw: the search matches the title as it is, so Sonarr must not strip commas and apostrophes.
          search: { '@_available': 'yes', '@_supportedParams': 'q', '@_searchEngine': 'raw' },
          'tv-search': { '@_available': 'yes', '@_supportedParams': 'q,season,ep', '@_searchEngine': 'raw' },
          'movie-search': { '@_available': 'no', '@_supportedParams': 'q' },
        },
        categories: {
          category: {
            '@_id': CATEGORY_TV,
            '@_name': 'TV',
            subcat: { '@_id': CATEGORY_ANIME, '@_name': 'Anime' },
          },
        },
      },
    })
  }

  private buildResultsXml({ items, total, offset, term }: ResultsPage): string {
    const host = this.config.get('host', 'localhost')
    const port = this.config.get('port', 3033)
    // Without this, isPermaLink="true" comes out with no value, which is not valid XML.
    const builder = new XMLBuilder({ ignoreAttributes: false, format: true, suppressBooleanAttributes: false })

    return builder.build({
      rss: {
        '@_version': '2.0',
        '@_xmlns:atom': 'http://www.w3.org/2005/Atom',
        '@_xmlns:torznab': 'http://torznab.com/schemas/2015/feed',
        channel: {
          title: 'anime-rss - Torznab',
          description: 'Torznab feed for Sonarr',
          link: `http://${host}:${port}/`,
          language: 'en',
          'torznab:response': { '@_offset': offset, '@_total': total },
          item: items.map((item) => this.buildItem({ item, host, port, term })),
        },
      },
    })
  }

  private buildItem({ item, host, port, term }: FeedItem): object {
    const dateFormatted = DateFormatter.format(item.pubDate, 'ddd, DD MMM YYYY HH:mm:ss -0000')
    const page = `http://${host}:${port}/${item.id}`

    // Omitted when unknown: Sonarr then skips its size check.
    const hasSize = Boolean(item.size)
    const infohash = infohashOf(item.magnet)
    const marker = parseLanguageMarker(item.languageMarker)

    return {
      title: titleWithMarker({ ...item, title: adjustedTitle(item.title, term) }),
      guid: { '@_isPermaLink': 'true', '#text': page },
      link: item.magnet,
      pubDate: dateFormatted,
      ...(hasSize ? { size: item.size } : {}),
      category: CATEGORY_ANIME,
      enclosure: {
        '@_url': item.magnet,
        ...(hasSize ? { '@_length': item.size } : {}),
        '@_type': 'application/x-bittorrent',
      },
      'torznab:attr': [
        { '@_name': 'category', '@_value': String(CATEGORY_ANIME) },
        ...(hasSize ? [{ '@_name': 'size', '@_value': String(item.size) }] : []),
        ...(marker ? [{ '@_name': 'tag', '@_value': INDEXER_FLAG[marker] }] : []),
        { '@_name': 'seeders', '@_value': String(FAKE_SEEDERS) },
        { '@_name': 'peers', '@_value': String(FAKE_SEEDERS + FAKE_PEERS) },
        { '@_name': 'magneturl', '@_value': item.magnet },
        // Sonarr compares blocklisted torrents by it; without it, only by title within the same indexer.
        ...(infohash ? [{ '@_name': 'infohash', '@_value': infohash }] : []),
      ],
    }
  }
}
