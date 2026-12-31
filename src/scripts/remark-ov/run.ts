import { Prisma, PrismaClient } from '@prisma/client'

import { LanguageRules } from '../../utils/language-marker'
import { planRemark, Remark, STORED_MARKER } from './plan'

const TIMEOUT_MS = 60 * 1000

const transitionOf = ({ before, after }: Remark) => `${before} → ${after ?? 'sem marcador'}`

function buildReport(remarks: Remark[], readCount: number, isApply: boolean): string {
  const transitions = [...new Set(remarks.map(transitionOf))]
  const countOf = (transition: string) => remarks.filter((remark) => transitionOf(remark) === transition).length
  return [
    '== Mudanças (id | antes → depois | título)',
    ...remarks.map((remark) => `${remark.id} | ${transitionOf(remark)} | ${remark.title}`),
    `== Resumo: ${isApply ? 'GRAVADO' : 'dry-run, nada foi gravado'}`,
    `Lidos (${STORED_MARKER}): ${readCount}`,
    `Mudaram: ${remarks.length}`,
    ...transitions.map((transition) => `${transition}: ${countOf(transition)}`),
  ].join('\n')
}

async function readRules(tx: Prisma.TransactionClient): Promise<LanguageRules> {
  const accepted = await tx.acceptedTags.findMany({ select: { tag: true } })
  const groups = await tx.englishGroups.findMany({ select: { tag: true } })
  return { acceptedTags: accepted.map(({ tag }) => tag), englishGroups: groups.map(({ tag }) => tag) }
}

/**
 * Marks again the "OV" releases stored as Legenda EN and returns the report; without `isApply` it only reads.
 * One transaction, so it is all or nothing.
 * @example await runRemark({ prisma, isApply: false })
 */
export async function runRemark({ prisma, isApply }: { prisma: PrismaClient; isApply: boolean }): Promise<string> {
  return prisma.$transaction(
    async (tx) => {
      // The app waits to write until the end, and still reads.
      if (isApply) await tx.$executeRaw`LOCK TABLE "Torrent" IN SHARE ROW EXCLUSIVE MODE`
      else await tx.$executeRaw`SET TRANSACTION READ ONLY`
      const rows = await tx.torrent.findMany({
        where: { languageMarker: STORED_MARKER },
        select: { id: true, title: true, languageMarker: true },
        orderBy: { id: 'asc' },
      })
      const remarks = planRemark(rows, await readRules(tx))
      if (isApply) {
        for (const { id, after } of remarks) {
          await tx.torrent.update({ where: { id }, data: { languageMarker: after } })
        }
      }
      return buildReport(remarks, rows.length, isApply)
    },
    { timeout: TIMEOUT_MS }
  )
}
