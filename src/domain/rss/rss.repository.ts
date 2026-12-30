import { ConflictException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../../infra/database/prisma.service'
import { infohashOf } from '../../utils/release-identity'
import { withNumericSize } from '../../utils/release-size'

@Injectable()
export class RssRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list({ term, limit }: { term?: string; limit?: number }) {
    const termWithoutSeason = term?.split(/s\d/).pop().trim()
    const rows = await this.prisma.torrent.findMany({
      take: limit,
      where: termWithoutSeason ? { title: { contains: termWithoutSeason, mode: 'insensitive' } } : undefined,
      orderBy: { id: 'desc' },
    })
    return rows.map(withNumericSize)
  }

  async listAll() {
    const rows = await this.prisma.torrent.findMany({ take: 100, orderBy: { id: 'desc' } })
    return rows.map(withNumericSize)
  }

  async count() {
    return this.prisma.torrent.count({})
  }

  // The unique index on Torrent.infohash is what serializes concurrent creates:
  // the loser gets P2002, mapped to 409.
  async create(data: { title: string; magnet: string; pubDate: Date }) {
    try {
      const infohash = infohashOf(data.magnet)
      return withNumericSize(await this.prisma.torrent.create({ data: { ...data, infohash } }))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(`Torrent ${data.title} already exists`)
      }
      throw error
    }
  }
}
