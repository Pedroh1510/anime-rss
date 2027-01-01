import { pendingMigrations } from './history'

const FILES = ['20240101000000_init', '20240201000000_tags', '20240301000000_size']
const applied = (name: string) => ({ name, isFinished: true, isRolledBack: false })
const APP_TABLES = ['Torrent', '_prisma_migrations']

describe('pendingMigrations', () => {
  it('lists what the history does not have, in order', () => {
    const history = [applied(FILES[1])]

    expect(pendingMigrations({ files: [...FILES].reverse(), tables: APP_TABLES, history })).toEqual([
      FILES[0],
      FILES[2],
    ])
  })

  it('is empty when everything is applied, also with a newer migration this version does not know', () => {
    const history = [...FILES, '20990101000000_future'].map(applied)

    expect(pendingMigrations({ files: FILES, tables: APP_TABLES, history })).toEqual([])
  })

  it('lists every migration on an empty database', () => {
    expect(pendingMigrations({ files: FILES, tables: [], history: [] })).toEqual(FILES)
  })

  it.each([
    ['missing', ['Torrent']],
    ['empty', APP_TABLES],
  ])('refuses a database with tables whose history is %s', (_, tables) => {
    expect(() => pendingMigrations({ files: FILES, tables, history: [] })).toThrow(/migrate resolve --applied/)
  })

  it('refuses a history with a failed migration and names it', () => {
    const history = [applied(FILES[0]), { name: FILES[1], isFinished: false, isRolledBack: false }]

    expect(() => pendingMigrations({ files: FILES, tables: APP_TABLES, history })).toThrow(FILES[1])
  })

  it('a migration marked as rolled back is pending again', () => {
    const history = [applied(FILES[0]), applied(FILES[2]), { name: FILES[1], isFinished: false, isRolledBack: true }]

    expect(pendingMigrations({ files: FILES, tables: APP_TABLES, history })).toEqual([FILES[1]])
  })

  it('a migration applied after a rolled back attempt is not pending', () => {
    const history = [{ name: FILES[1], isFinished: false, isRolledBack: true }, ...FILES.map(applied)]

    expect(pendingMigrations({ files: FILES, tables: APP_TABLES, history })).toEqual([])
  })
})
