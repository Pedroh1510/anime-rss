import { migrateOnStart, StartSteps } from './start'

const BACKUP = '/backups/anime-rss-1.dump'

function arrange(overrides: Partial<StartSteps> = {}) {
  const calls: string[] = []
  const infos: string[] = []
  const errors: { backup?: string; message: string }[] = []
  const step =
    <T>(name: string, result: T) =>
    async () => {
      calls.push(name)
      return result
    }
  const steps: StartSteps = {
    listPending: step('listPending', ['1_a', '2_b']),
    backUp: step('backUp', BACKUP),
    pruneBackups: step('pruneBackups', undefined),
    migrate: step('migrate', undefined),
    ...overrides,
  }
  const log = {
    info: (message: string) => infos.push(message),
    error: (details: { backup?: string }, message: string) => errors.push({ ...details, message }),
  }
  return { calls, infos, errors, start: () => migrateOnStart({ steps, log, secrets: ['s3cret', ''] }) }
}

const failing = (message: string) => async () => {
  throw new Error(message)
}

describe('migrateOnStart', () => {
  it('without pending migrations it neither backs up nor migrates', async () => {
    const { calls, start } = arrange({ listPending: async () => [] })

    expect(await start()).toBe(true)
    expect(calls).toEqual([])
  })

  it('with pending migrations it backs up before migrating and logs the backup path', async () => {
    const { calls, infos, start } = arrange()

    expect(await start()).toBe(true)
    expect(calls).toEqual(['listPending', 'backUp', 'pruneBackups', 'migrate'])
    expect(infos.join('\n')).toContain(BACKUP)
  })

  it('a failed check stops everything', async () => {
    const { calls, errors, start } = arrange({ listPending: failing('history missing') })

    expect(await start()).toBe(false)
    expect(calls).toEqual([])
    expect(errors[0].message).toContain('history missing')
  })

  it('a failed backup stops the migration', async () => {
    const { calls, errors, start } = arrange({ backUp: failing('disk full') })

    expect(await start()).toBe(false)
    expect(calls).toEqual(['listPending'])
    expect(errors).toEqual([{ backup: undefined, message: expect.stringContaining('disk full') }])
  })

  it('a failed migration reports the error and the backup path', async () => {
    const { errors, start } = arrange({ migrate: failing('bad column') })

    expect(await start()).toBe(false)
    expect(errors).toEqual([{ backup: BACKUP, message: expect.stringContaining('bad column') }])
  })

  it('never logs the password', async () => {
    const { errors, start } = arrange({ migrate: failing('postgresql://u:s3cret@db s3cret') })

    await start()

    expect(errors[0].message).toContain('postgresql://u:***@db ***')
  })
})
