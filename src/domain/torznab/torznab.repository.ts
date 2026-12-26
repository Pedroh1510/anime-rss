import { Injectable } from '@nestjs/common'

import { PrismaService } from '../../infra/database/prisma.service'
import { withNumericSize } from '../../utils/release-size'

@Injectable()
export class TorznabRepository {
  constructor(private readonly prisma: PrismaService) {}

  async search({ term, skip, take }: { term?: string; skip: number; take: number }) {
    const rows = await this.prisma.torrent.findMany({
      where: term ? { title: { contains: term, mode: 'insensitive' } } : undefined,
      orderBy: { id: 'desc' },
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
