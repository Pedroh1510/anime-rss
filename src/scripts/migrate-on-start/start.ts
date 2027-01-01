export interface StartSteps {
  listPending: () => Promise<string[]>
  /** Answers the path of the backup. */
  backUp: () => Promise<string>
  pruneBackups: () => Promise<void>
  migrate: () => Promise<void>
}

export interface StartLog {
  info: (message: string) => void
  error: (details: { backup?: string }, message: string) => void
}

function withoutSecrets(text: string, secrets: string[]): string {
  return secrets.filter(Boolean).reduce((clean, secret) => clean.replaceAll(secret, '***'), text)
}

/**
 * Brings the database structure up to date before the app starts: nothing to do without pending migrations,
 * otherwise a backup and then the migrations. Answers false when a step failed and the app must not start.
 * @example const isReady = await migrateOnStart({ steps, log, secrets: [password] })
 */
export async function migrateOnStart(options: {
  steps: StartSteps
  log: StartLog
  secrets: string[]
}): Promise<boolean> {
  const { steps, log, secrets } = options
  let step = 'checking pending migrations'
  let backup: string | undefined
  try {
    const pending = await steps.listPending()
    if (!pending.length) {
      log.info('No pending migrations')
      return true
    }
    log.info(`Pending migrations: ${pending.join(', ')}`)

    step = 'backing up the database'
    backup = await steps.backUp()
    log.info(`Database backup: ${backup}`)

    step = 'removing old backups'
    await steps.pruneBackups()

    step = 'applying migrations'
    await steps.migrate()
    log.info(`Migrations applied: ${pending.join(', ')}`)
    return true
  } catch (error) {
    log.error({ backup }, withoutSecrets(`Startup failed while ${step}: ${(error as Error).message}`, secrets))
    return false
  }
}
