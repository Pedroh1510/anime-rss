import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { deployMigrations } from './deploy'

let root: string

/** Stands in for the Prisma CLI: a real script run by the real Node. */
async function fakeCli(body: string): Promise<string> {
  const cli = join(root, 'cli.js')
  await writeFile(cli, body)
  return cli
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'deploy-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('deployMigrations', () => {
  it('runs `migrate deploy`', async () => {
    const cli = await fakeCli('if (process.argv.slice(2).join(" ") !== "migrate deploy") process.exit(1)')

    await expect(deployMigrations(cli)).resolves.toBeUndefined()
  })

  it('a failure carries everything the CLI printed', async () => {
    const cli = await fakeCli(
      'console.log("Applying migration `3_bad`"); console.error("Error: P3018"); process.exitCode = 1'
    )

    await expect(deployMigrations(cli)).rejects.toThrow(/Applying migration `3_bad`[^]*Error: P3018/)
  })
})
