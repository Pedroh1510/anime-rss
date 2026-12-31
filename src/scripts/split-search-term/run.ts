import { Prisma, PrismaClient } from '@prisma/client'

import { parseTerms, planSplit, SplitPlan, StoredRelease } from './plan'

const TIMEOUT_MS = 5 * 60 * 1000
const MAX_LEFTOVERS = 100

function buildReport(plan: SplitPlan, before: StoredRelease[], isApply: boolean): string {
  const titleBefore = new Map(before.map((row) => [row.id, row.title]))
  const leftoverCount = plan.leftovers.reduce((total, { count }) => total + count, 0)
  return [
    `== Mudanças (id | termo | título novo | título antigo)`,
    ...plan.changes.map((row) => `${row.id} | ${row.searchTerm} | ${row.title} | ${titleBefore.get(row.id)}`),
    `== O que vem antes do [Grupo] nos que ficaram (até ${MAX_LEFTOVERS}, mais comuns primeiro)`,
    ...plan.leftovers.slice(0, MAX_LEFTOVERS).map(({ prefix, count }) => `${count} | ${prefix}`),
    `== Resumo: ${isApply ? 'GRAVADO' : 'dry-run, nada foi gravado'}`,
    `Linhas lidas: ${before.length}`,
    `Separadas: ${plan.splitCount}`,
    `Juntadas por título repetido (sem infohash): ${plan.removedIds.length}`,
    `No formato "X [Grupo]" que ficaram: ${leftoverCount}`,
  ].join('\n')
}

/** Full copy on the first run; later ones only add the rows it does not have, so the original titles stay. */
async function backUp(tx: Prisma.TransactionClient, ids: number[]): Promise<void> {
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS "Torrent_backup_prefixo_20261231" AS SELECT * FROM "Torrent"`
  await tx.$executeRaw`
    INSERT INTO "Torrent_backup_prefixo_20261231"
    SELECT t.* FROM "Torrent" AS t
    WHERE t.id = ANY (${ids})
      AND NOT EXISTS (SELECT 1 FROM "Torrent_backup_prefixo_20261231" AS b WHERE b.id = t.id)`
}

async function write(tx: Prisma.TransactionClient, { changes, removedIds }: SplitPlan): Promise<void> {
  await backUp(tx, [...changes.map((row) => row.id), ...removedIds])
  await tx.torrent.deleteMany({ where: { id: { in: removedIds } } })
  // Shortest first: without infohash the title is unique, and one may take the title that a shorter one leaves.
  const ordered = [...changes].sort((a, b) => a.title.length - b.title.length)
  for (const { id, title, searchTerm, size, pubDate, languageMarker } of ordered) {
    await tx.torrent.update({ where: { id }, data: { title, searchTerm, size, pubDate, languageMarker } })
  }
}

/**
 * Moves the known terms from the titles to the column and returns the report; without `isApply` it only reads.
 * One transaction, so it is all or nothing.
 * @example await runSplit({ prisma, terms: 'Frieren\nBleach', isApply: false })
 */
export async function runSplit(options: { prisma: PrismaClient; terms: string; isApply: boolean }): Promise<string> {
  const { prisma, isApply } = options
  const terms = parseTerms(options.terms)
  if (!terms.size) throw new Error('A lista de termos está vazia: mande um termo por linha na entrada padrão')

  return prisma.$transaction(
    async (tx) => {
      // The app waits to write until the end, and still reads.
      if (isApply) await tx.$executeRaw`LOCK TABLE "Torrent" IN SHARE ROW EXCLUSIVE MODE`
      else await tx.$executeRaw`SET TRANSACTION READ ONLY`
      const rows = await tx.torrent.findMany({ orderBy: { id: 'asc' } })
      const plan = planSplit(rows, terms)
      if (isApply) await write(tx, plan)
      return buildReport(plan, rows, isApply)
    },
    { timeout: TIMEOUT_MS }
  )
}
