import { Injectable, Logger } from '@nestjs/common'
import axios from 'axios'
import { load } from 'cheerio'

import { DateFormatter } from '../../utils/date-formatter'
import {
  createLanguageClassifier,
  isPortugueseMarker,
  LanguageClassifier,
  LanguageMarker,
  normalizeText,
} from '../../utils/language-marker'
import { parseReleaseSize } from '../../utils/release-size'
import { decodeEntryTitle } from '../../utils/title-entities'
import { TorrentService } from '../shared/torrent.service'
import { XmlService } from '../shared/xml.service'
import { ExtractedItem, ExtractorRepository } from './extractor.repository'

const nyaaApi = axios.create({ baseURL: 'https://nyaa.si' })

interface ScanContext {
  classifier: LanguageClassifier
  verifyTags: string[]
  /** Opens the page of every release the title does not settle, not only of the ones with a verify tag. */
  processAllItems: boolean
  /** Legenda EN is kept only here; a Varredura would fill the feed with releases nobody asked for. */
  isTermSearch: boolean
}

/** The search term as text; undefined for a Varredura and for filter objects without a text `q`. */
function resolveTerm(term: unknown): string | undefined {
  const text = typeof term === 'string' ? term : (term as { q?: unknown } | undefined)?.q
  return typeof text === 'string' ? text.trim() || undefined : undefined
}

@Injectable()
export class NyaaService {
  private readonly logger = new Logger(NyaaService.name)

  constructor(
    private readonly xmlService: XmlService,
    private readonly torrentService: TorrentService,
    private readonly repository: ExtractorRepository
  ) {}

  private async searchXml(q: string | undefined) {
    return nyaaApi
      .get('/', {
        params: {
          page: 'rss',
          c: '1_0',
          q,
        },
      })
      .then((response) => response.data)
      .catch((e) => {
        this.logger.error(e)
        return null
      })
  }

  async *extractor(term?: unknown, processAllItems = false): AsyncGenerator<ExtractedItem> {
    this.logger.log('Extractor Nyaa -> start')
    const query = resolveTerm(term)
    const xml = await this.searchXml(query)
    if (!xml) return
    const json = this.xmlService.parserToJson(xml) as any
    const isValidXml = json?.rss && json.rss?.channel && json.rss.channel?.item !== undefined
    if (!isValidXml) return
    const entries: any[] = [json.rss.channel.item].flat().map(decodeEntryTitle)
    const { accepted, verify, englishGroups } = await this.repository.listTags()
    const context: ScanContext = {
      classifier: createLanguageClassifier({
        acceptedTags: accepted.map((item) => item.tag),
        englishGroups: englishGroups.map((item) => item.tag),
      }),
      verifyTags: verify.map((item) => normalizeText(item.tag)),
      processAllItems,
      isTermSearch: query !== undefined,
    }
    const promises: Promise<ExtractedItem | null>[] = []
    const processItem = async (item: any): Promise<ExtractedItem | null> => {
      const languageMarker = await this.findMarker(item, context)
      if (!languageMarker) return null
      const dateIgnoreWeekday = item.pubDate.split(', ').slice(1).join(', ')
      const link = await this.fetchMagnet(item)
      if (!link) return null

      const isTermMissing = query !== undefined && !item.title.toLowerCase().includes(query.toLowerCase())
      return {
        title: item.title,
        term: isTermMissing ? query : undefined,
        link,
        date: DateFormatter.toDate(dateIgnoreWeekday, 'DD MMM YYYY HH:mm:ss ZZ'),
        size: parseReleaseSize(item['nyaa:size']),
        languageMarker,
      }
    }
    const maxParallelRequest = 1
    for (const item of entries) {
      promises.push(processItem(item))
      if (promises.length >= maxParallelRequest) {
        const responses = await Promise.all(promises)
        for (const response of responses) {
          if (!response) continue
          yield response
        }
        promises.length = 0
      }
    }
    if (promises.length) {
      const responses = await Promise.all(promises)
      for (const response of responses) {
        if (!response) continue
        yield response
      }
    }

    this.logger.log('Extractor Nyaa -> end')
  }

  /** The marker of a release to keep, or null to discard it; opens the release page only when the title is not enough. */
  private async findMarker(item: any, context: ScanContext): Promise<LanguageMarker | null> {
    const { classifier, verifyTags, processAllItems, isTermSearch } = context
    const title = String(item.title)
    const markerByTitle = classifier.classify(title)
    const isAcceptedByTitle = isPortugueseMarker(markerByTitle)
    if (isAcceptedByTitle && !classifier.isDubUnconfirmed(title)) return markerByTitle

    const isVerify = verifyTags.some((tag) => normalizeText(title).includes(tag))
    if (!isAcceptedByTitle && !isVerify && !processAllItems) return null

    const description = await this.fetchDescription(item.link.includes('.torrent') ? item.guid : item.link)
    // Unread, it may have pt-BR: storing the release as Legenda EN would be a guess. The next search tries again.
    if (description === null) return isAcceptedByTitle ? markerByTitle : null
    const marker = classifier.classify(title, description)
    return isTermSearch || isPortugueseMarker(marker) ? marker : null
  }

  /** Text of the release description; null when the page could not be read. */
  private async fetchDescription(url: string): Promise<string | null> {
    try {
      const { data } = await axios.get(url)
      const description = load(data)('#torrent-description')
      return description.length ? description.text() : null
    } catch (error) {
      this.logger.warn(`Nyaa description failed: ${url}: ${(error as Error)?.message}`)
      return null
    }
  }

  /** One release whose .torrent fails is skipped, so it does not end the scan for the others. */
  private async fetchMagnet(item: any): Promise<string | null> {
    try {
      const magnet = await this.torrentService.magnetByLinkFile(item.link)
      await this.torrentService.magnetInfo(magnet)
      return magnet
    } catch (error) {
      this.logger.warn(`Nyaa torrent failed: ${item.link}: ${(error as Error)?.message}`)
      return null
    }
  }
}
