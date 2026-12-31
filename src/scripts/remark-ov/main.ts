// Marks again the "OV" releases without subtitles that older versions stored as Legenda EN.
// The database comes from DATABASE_URL. Dry-run unless --apply is given.
//   node dist/scripts/remark-ov/main.js [--apply]
import { PrismaClient } from '@prisma/client'
import { parseArgs } from 'node:util'

import { runRemark } from './run'

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } })
  const prisma = new PrismaClient()
  try {
    const report = await runRemark({ prisma, isApply: values.apply })
    process.stdout.write(`${report}\n`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: Error) => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
