import { Injectable } from '@nestjs/common'

import { PrismaService } from '../../infra/database/prisma.service'
import { withNumericSize } from '../../utils/release-size'

@Injectable()
export class TorznabRepository {
  constructor(private readonly prisma: PrismaService) {}

  async search({ term, skip, take }: { term?: string; skip: number; take: number }) {
    const rows = await this.prisma.torrent.findMany({
      where: term ? { title: { contains: term, mode: 'insensitive' } } : undefined,
      // A term search stores old releases with new ids; by id they would push the recent ones out of the feed Sonarr polls.
      orderBy: term ? { id: 'desc' } : [{ pubDate: 'desc' }, { id: 'desc' }],
      skip,
      take,
    })
    return rows.map(withNumericSize)
  }

  async count({ term }: { term?: string }) {
    return this.prisma.torrent.count({
      where: term ? { title: { contains: term, mode: 'insensitive' } } : undefined,
    })
  }
}
