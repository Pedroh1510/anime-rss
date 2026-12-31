import { Injectable } from '@nestjs/common'

import { PrismaService } from '../../infra/database/prisma.service'
import { markerOfTrustedTitle, parseLanguageMarker } from '../../utils/language-marker'
import { infohashOf } from '../../utils/release-identity'

@Injectable()
export class AdmRepository {
  constructor(private readonly prisma: PrismaService) {}

  async *listAll() {
    const total = await this.prisma.torrent.count({})
    const pageSize = 100
    for (let skip = 0; skip < total; skip += pageSize) {
      const rows = await this.prisma.torrent.findMany({ take: pageSize, skip })
      for (const row of rows) yield row
    }
  }

  async insert(data: {
    magnet: string
    pubDate: Date
    title: string
    size?: bigint | null
    languageMarker?: string | null
    searchTerm?: string | null
  }) {
    const languageMarker = parseLanguageMarker(data.languageMarker) ?? markerOfTrustedTitle(data.title)
    // An empty CSV cell comes as ''.
    const searchTerm = data.searchTerm || null
    const infohash = infohashOf(data.magnet)
    await this.prisma.torrent.create({ data: { ...data, infohash, languageMarker, searchTerm } })
  }

  async deleteAll() {
    await this.prisma.torrent.deleteMany()
  }

  async insertAcceptedTags(data: { tag: string }[]) {
    await this.prisma.acceptedTags.createMany({ data })
  }

  async insertVerifyTags(data: { tag: string }[]) {
    await this.prisma.verifyTags.createMany({ data })
  }

  /** Some groups come with the migration, so one that is already there is not an error. */
  async insertEnglishGroups(data: { tag: string }[]) {
    await this.prisma.englishGroups.createMany({ data, skipDuplicates: true })
  }

  async listEnglishGroups() {
    return this.prisma.englishGroups.findMany({ select: { tag: true } })
  }

  async listAcceptedTags() {
    return this.prisma.acceptedTags.findMany({ select: { tag: true } })
  }

  async listVerifyTags() {
    return this.prisma.verifyTags.findMany({ select: { tag: true } })
  }
}
