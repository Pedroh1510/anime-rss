// Moves the Termo de busca that older versions stored in front of the titles to its own column.
// Terms come from the standard input, one per line; the database, from DATABASE_URL. Dry-run unless --apply is given.
//   node dist/scripts/split-search-term/main.js [--apply] < termos.txt
import { PrismaClient } from '@prisma/client'
import { text } from 'node:stream/consumers'
import { parseArgs } from 'node:util'

import { runSplit } from './run'

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } })
  const prisma = new PrismaClient()
  try {
    const report = await runSplit({ prisma, terms: await text(process.stdin), isApply: values.apply })
    process.stdout.write(`${report}\n`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: Error) => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
