import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { backUpDatabase, pruneBackups } from './backup'

const PASSWORD = 's3cret-password'
const DUMP = 'anime-rss-2027-01-02T03-04-05-678Z.dump'

let root: string
let dir: string

/** Stands in for pg_dump: a real process that gets the real arguments and environment. */
async function fakePgDump(body: string): Promise<string> {
  const command = join(root, 'pg_dump')
  const readOut = `for arg in "$@"; do case "$arg" in --file=*) out="\${arg#--file=}";; esac; done`
  await writeFile(command, `#!/bin/sh\n${readOut}\n${body}\n`, { mode: 0o755 })
  return command
}

const backUp = (command: string) =>
  backUpDatabase({
    dir,
    command,
    environment: { PGHOST: 'db', PGPASSWORD: PASSWORD },
    schema: 'public',
    now: new Date('2027-01-02T03:04:05.678Z'),
  })

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'db-backup-'))
  dir = join(root, 'db-backups')
  await mkdir(dir)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('backUpDatabase', () => {
  it('answers the path of a dump only its owner can read', async () => {
    const path = await backUp(await fakePgDump('echo dump > "$out"'))

    expect(path).toBe(join(dir, DUMP))
    expect(await readFile(path, 'utf8')).toBe('dump\n')
    expect((await stat(path)).mode & 0o777).toBe(0o600)
    expect(await readdir(dir)).toEqual([DUMP])
  })

  it('leaves out the tables that are not of the app, with their id sequences', async () => {
    const path = await backUp(await fakePgDump('printf "%s\\n" "$@" > "$out"'))

    const args = (await readFile(path, 'utf8')).split('\n')
    expect(args).toContain('--schema="public"')
    const copies = ['20261230', 'entidades_20261230', 'prefixo_20261231'].map((suffix) => `Torrent_backup_${suffix}`)
    for (const name of [...copies, 'Mangas', 'MangasCatalog', 'Chapters', 'SiteManga', 'SiteMangaSelector']) {
      expect(args).toContain(`--exclude-table="public"."${name}"`)
      expect(args).toContain(`--exclude-table="public"."${name}_id_seq"`)
    }
  })

  it('hands the password to pg_dump by environment, never by argument', async () => {
    const path = await backUp(await fakePgDump('echo "$*" > "$out"; echo "$PGPASSWORD" >> "$out"'))

    const [args, password] = (await readFile(path, 'utf8')).split('\n')
    expect(args).not.toContain(PASSWORD)
    expect(password).toBe(PASSWORD)
  })

  it('a dump that fails halfway leaves no file and reports what pg_dump said', async () => {
    const command = await fakePgDump('echo half > "$out"; echo "connection lost" >&2; exit 1')

    await expect(backUp(command)).rejects.toThrow('connection lost')
    expect(await readdir(dir)).toEqual([])
  })

  it('an empty dump is a failure even when pg_dump exits with 0', async () => {
    await expect(backUp(await fakePgDump('exit 0'))).rejects.toThrow('empty')
    expect(await readdir(dir)).toEqual([])
  })

  it('a missing folder is a failure and is not created', async () => {
    await rm(dir, { recursive: true })

    await expect(backUp(await fakePgDump('echo dump > "$out"'))).rejects.toThrow(/db-backups.*volume/)
    expect(await readdir(root)).toEqual(['pg_dump'])
  })

  it('a folder without write permission is a failure', async () => {
    await chmod(dir, 0o500)

    await expect(backUp(await fakePgDump('echo dump > "$out"'))).rejects.toThrow(/db-backups.*volume/)
  })

  it('a file in place of the folder is a failure', async () => {
    await rm(dir, { recursive: true })
    await writeFile(dir, '', { mode: 0o755 })

    await expect(backUp(await fakePgDump('echo dump > "$out"'))).rejects.toThrow(/db-backups.*volume/)
  })
})

describe('pruneBackups', () => {
  it('keeps the 10 newest dumps, drops interrupted ones and ignores other files', async () => {
    const dumps = Array.from({ length: 12 }, (_, index) => `anime-rss-2026-12-${index + 10}T00-00-00-000Z.dump`)
    for (const name of [...dumps, `${DUMP}.partial`, 'manual.dump']) await writeFile(join(dir, name), 'x')

    await pruneBackups(dir)

    expect((await readdir(dir)).sort()).toEqual([...dumps.slice(2), 'manual.dump'])
  })

  it('removes nothing while there are 10 or fewer', async () => {
    await writeFile(join(dir, DUMP), 'x')

    await pruneBackups(dir)

    expect(await readdir(dir)).toEqual([DUMP])
  })
})
