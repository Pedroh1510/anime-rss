import { Injectable } from '@nestjs/common'

import { PrismaService } from '../../infra/database/prisma.service'

/** One release read from a Fonte; `size` is in bytes, null when the Fonte does not report it. */
export interface ExtractedItem {
  title: string
  link: string
  date: Date
  size?: number | null
}

@Injectable()
export class ExtractorRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Upserts by title. A release seen again gains its size, but an unknown size never erases a known one. */
  async save(item: ExtractedItem): Promise<void> {
    const size = item.size ?? null
    await this.prisma.torrent
      .upsert({
        where: { title: item.title },
        create: { magnet: item.link, title: item.title, pubDate: item.date, size },
        update: size === null ? {} : { size },
      })
      .catch(() => {})
  }

  async listTags() {
    return {
      accepted: await this.prisma.acceptedTags.findMany({ select: { tag: true } }),
      verify: await this.prisma.verifyTags.findMany({ select: { tag: true } }),
    }
  }
}
