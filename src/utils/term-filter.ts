import { Prisma } from '@prisma/client'

/**
 * Filter for the releases of a term: in the title or, when the title does not have that name, in the Termo de busca.
 * @example prisma.torrent.findMany({ where: matchesTerm('Frieren') })
 */
export function matchesTerm(term: string | undefined): Prisma.TorrentWhereInput | undefined {
  if (!term) return undefined
  const filter = { contains: term, mode: 'insensitive' as const }
  return { OR: [{ title: filter }, { searchTerm: filter }] }
}
