import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../../infra/database/prisma.service'
import { titlePattern } from '../../utils/nyaa-name'

const PUBLIC_FIELDS = { id: true, name: true, tvdbId: true, seriesTitle: true }

const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code

@Injectable()
export class NyaaNameRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(tvdbId?: number) {
    return this.prisma.nyaaName.findMany({ where: { tvdbId }, orderBy: { id: 'asc' }, select: PUBLIC_FIELDS })
  }

  async findByKey(nameKey: string) {
    return this.prisma.nyaaName.findUnique({ where: { nameKey }, select: PUBLIC_FIELDS })
  }

  /** Null when the name is already there; the unique index decides between concurrent creates. */
  async create(data: { name: string; nameKey: string; tvdbId: number; seriesTitle: string }) {
    try {
      return await this.prisma.nyaaName.create({ data, select: PUBLIC_FIELDS })
    } catch (error) {
      if (isPrismaError(error, 'P2002')) return null
      throw error
    }
  }

  /** False when there is no such name. */
  async delete(id: number): Promise<boolean> {
    const { count } = await this.prisma.nyaaName.deleteMany({ where: { id } })
    return count > 0
  }

  /** Releases that may have one of the names, newest first; the caller checks whole words, which LIKE does not. */
  async findCandidates(names: string[]) {
    return this.prisma.$queryRaw<{ id: number; title: string }[]>`
      SELECT id, title FROM "Torrent"
      WHERE regexp_replace(normalize(title, NFD), '[\u0300-\u036f''’]', '', 'g') ILIKE ANY (${names.map(titlePattern)})
      ORDER BY "pubDate" DESC, id DESC`
  }
}
