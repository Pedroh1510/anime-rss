import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

// No calls to the Prisma servers while the container starts.
const QUIET_CLI = { CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1', NO_COLOR: '1' }

/** Applies the pending migrations with the Prisma CLI, which reads DATABASE_URL from the environment. */
export async function deployMigrations(cli: string = require.resolve('prisma/build/index.js')): Promise<void> {
  try {
    await run(process.execPath, [cli, 'migrate', 'deploy'], { env: { ...process.env, ...QUIET_CLI } })
  } catch (error) {
    const { stdout = '', stderr = '', message } = error as Error & { stdout?: string; stderr?: string }
    // The migration being applied is in stdout and the reason of the failure in stderr.
    throw new Error(`${stdout}${stderr}`.trim() || message)
  }
}
