import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../../infra/database/prisma.service'
import { LanguageMarker, strongestMarker } from '../../utils/language-marker'
import { infohashOf, mergeRelease, releaseTitle } from '../../utils/release-identity'

/** One release read from a Fonte; `size` is in bytes, null when the Fonte does not report it. */
export interface ExtractedItem {
  title: string
  link: string
  date: Date
  languageMarker: LanguageMarker
  size?: number | null
  /** Search term to put in front of the title; set only when the title does not already contain it. */
  term?: string
}

@Injectable()
export class ExtractorRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Saves one row per infohash (per title when the magnet has none), merging what each sighting brings. */
  async save(item: ExtractedItem): Promise<void> {
    const infohash = infohashOf(item.link)
    const title = releaseTitle(item)
    await this.prisma.$transaction(async (tx) => {
      // Varredura and Busca workers run at the same time; without the lock both could read "not stored yet".
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${infohash ?? title}))`
      const stored = await tx.torrent.findFirst({ where: infohash ? { infohash } : { infohash: null, title } })
      if (stored) {
        await tx.torrent.update({ where: { id: stored.id }, data: this.changesFor(stored, item) })
        return
      }
      const size = item.size == null ? null : BigInt(item.size)
      const { link: magnet, date: pubDate, languageMarker } = item
      await tx.torrent.create({ data: { magnet, title, infohash, pubDate, size, languageMarker } })
    })
  }

  private changesFor(stored: Prisma.TorrentGetPayload<object>, item: ExtractedItem): Prisma.TorrentUpdateInput {
    const { title, magnet, size } = mergeRelease(stored, item)
    const languageMarker = strongestMarker(stored.languageMarker, item.languageMarker)
    // Same title is weak evidence of same content, so another magnet's trackers are not mixed in.
    return stored.infohash ? { title, magnet, size, languageMarker } : { size, languageMarker }
  }

  async listTags() {
    return {
      accepted: await this.prisma.acceptedTags.findMany({ select: { tag: true } }),
      verify: await this.prisma.verifyTags.findMany({ select: { tag: true } }),
      englishGroups: await this.prisma.englishGroups.findMany({ select: { tag: true } }),
    }
  }
}
