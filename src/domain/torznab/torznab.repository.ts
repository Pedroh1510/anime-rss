import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../../infra/database/prisma.service'
import { withNumericSize } from '../../utils/release-size'
import { matchesTerm } from '../../utils/term-filter'

interface SearchFilter {
  term?: string
  /** Releases found by a Nome no Nyaa of the series, besides the ones of the term. */
  releaseIds?: number[]
}

function matchesSearch({ term, releaseIds }: SearchFilter): Prisma.TorrentWhereInput | undefined {
  const byTerm = matchesTerm(term)
  return byTerm && releaseIds?.length ? { OR: [byTerm, { id: { in: releaseIds } }] } : byTerm
}

@Injectable()
export class TorznabRepository {
  constructor(private readonly prisma: PrismaService) {}

  async search({ term, releaseIds, skip, take }: SearchFilter & { skip: number; take: number }) {
    const rows = await this.prisma.torrent.findMany({
      where: matchesSearch({ term, releaseIds }),
      // A term search stores old releases with new ids; by id they would push the recent ones out of the feed Sonarr polls.
      orderBy: term ? { id: 'desc' } : [{ pubDate: 'desc' }, { id: 'desc' }],
      skip,
      take,
    })
    return rows.map(withNumericSize)
  }

  async count(filter: SearchFilter) {
    return this.prisma.torrent.count({
      where: matchesSearch(filter),
    })
  }
}
