import { PrismaClient } from '@prisma/client'
import { parse } from 'dotenv'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ExtractorRepository } from '../src/domain/extractor/extractor.repository'
import { PrismaService } from '../src/infra/database/prisma.service'
import { infohashOf } from '../src/utils/release-identity'

// Runs the real migrations in a throwaway database of the dev Postgres (npm run services:up),
// or of the server in TEST_DATABASE_URL. The database is created here and dropped at the end.
const MIGRATION = '20261230120000_torrent_infohash'
const SERVER_URL = process.env.TEST_DATABASE_URL ?? parse(readFileSync('.env.development')).DATABASE_URL
const DATABASE = `release_identity_${process.pid}`

const HEX = 'c12fe1c06bba254a9dc9f519b335aa7c1367a88a'
const BASE32 = 'YEX6DQDLXISUVHOJ6UM3GNNKPQJWPKEK'
const hashOf = (digit: string) => digit.repeat(40)
const magnetOf = (hash: string, rest = '') => `magnet:?xt=urn:btih:${hash}${rest}`

const databaseUrl = () => {
  const url = new URL(SERVER_URL)
  url.pathname = `/${DATABASE}`
  return url.href
}

function deploy(prismaDir: string) {
  const args = ['prisma', 'migrate', 'deploy', '--schema', join(prismaDir, 'schema.prisma')]
  const result = spawnSync('npx', args, { env: { ...process.env, DATABASE_URL: databaseUrl() }, encoding: 'utf-8' })
  if (result.status !== 0) throw new Error(`migrate deploy failed: ${result.stdout}${result.stderr}`)
}

const day = (n: number) => new Date(Date.UTC(2026, 0, n))

// [title, magnet, day of pubDate, size]; ids follow this order, starting at 1.
const LEGACY_ROWS: [string, string, number, number | null][] = [
  // 1-3: Varredura (space), Busca (term) and filter object, same torrent; hash in three spellings
  [' [A] Sousou - 01', magnetOf(HEX, '&dn=scan&tr=udp%3A%2F%2Fa&tr=udp%3A%2F%2Fb'), 5, null],
  ['Frieren [A] Sousou - 01', magnetOf(HEX.toUpperCase(), '&dn=term&tr=udp%3A%2F%2Fb&tr=udp%3A%2F%2Fc'), 3, 100],
  ['[object Object] [A] Sousou - 01', magnetOf(BASE32, '&tr=udp://a&tr=udp://d'), 4, 900],
  // 4-5: term in front of a title without brackets
  ['Dungeon Meshi S01E01', magnetOf(hashOf('1')), 1, null],
  ['Delicious in Dungeon Dungeon Meshi S01E01', magnetOf(hashOf('1')), 2, null],
  // 6-7: term title and an original one that differ (other Fonte)
  ['[Erai] Sousou 02', magnetOf(hashOf('2')), 1, null],
  ['Frieren [A] Sousou - 02', magnetOf(hashOf('2')), 1, null],
  // 8-9: no term in the group; a leading space is not a term
  [' Bleach - 01 [B]', magnetOf(hashOf('3')), 1, null],
  ['[B] Bleach - 01', magnetOf(hashOf('3')), 1, null],
  // 10-11: different torrents whose titles collide once trimmed
  [' [C] Naruto', magnetOf(hashOf('4')), 1, null],
  ['[C] Naruto', magnetOf(hashOf('5')), 1, null],
  // 12-13: no btih, colliding once trimmed
  [' [D] Sem hash', 'magnet:?dn=x&tr=a', 2, null],
  ['[D] Sem hash', 'magnet:?dn=y&tr=b', 1, 50],
  // 14: alone, with a term; must stay as it is
  ['Frieren [A] Sousou - 03', magnetOf(hashOf('6'), '&tr=a&tr=a'), 1, 7],
]

let prisma: PrismaClient
let legacyDir: string

async function onServer(sql: string) {
  const server = new PrismaClient({ datasourceUrl: SERVER_URL })
  await server.$executeRawUnsafe(sql).finally(() => server.$disconnect())
}

beforeAll(async () => {
  await onServer(`CREATE DATABASE ${DATABASE}`)
  legacyDir = mkdtempSync(join(tmpdir(), 'prisma-legacy-'))
  cpSync('prisma', legacyDir, { recursive: true, filter: (path) => !path.includes(MIGRATION) })
  deploy(legacyDir)
  prisma = new PrismaClient({ datasourceUrl: databaseUrl() })
  for (const [title, magnet, pubDay, size] of LEGACY_ROWS) {
    await prisma.$executeRaw`INSERT INTO "Torrent" (title, magnet, "pubDate", size)
      VALUES (${title}, ${magnet}, ${day(pubDay)}, ${size})`
  }
  deploy('prisma')
})

afterAll(async () => {
  await prisma?.$disconnect()
  await onServer(`DROP DATABASE IF EXISTS ${DATABASE}`)
  if (legacyDir) rmSync(legacyDir, { recursive: true, force: true })
})

describe('migração do infohash', () => {
  it('junta cada infohash numa linha, com o menor id e o título com termo', async () => {
    const rows = await prisma.torrent.findMany({ orderBy: { id: 'asc' }, select: { id: true, title: true } })
    expect(rows).toEqual([
      { id: 1, title: 'Frieren [A] Sousou - 01' },
      { id: 4, title: 'Delicious in Dungeon Dungeon Meshi S01E01' },
      { id: 6, title: 'Frieren [A] Sousou - 02' },
      { id: 8, title: 'Bleach - 01 [B]' },
      { id: 10, title: '[C] Naruto' },
      { id: 11, title: '[C] Naruto' },
      { id: 12, title: '[D] Sem hash' },
      { id: 14, title: 'Frieren [A] Sousou - 03' },
    ])
  })

  it('guarda maior tamanho, data mais antiga, trackers unidos e o dn do título escolhido', async () => {
    expect(await prisma.torrent.findUnique({ where: { infohash: HEX } })).toMatchObject({
      size: 900n,
      pubDate: day(3),
      magnet: magnetOf(HEX.toUpperCase(), '&dn=term&tr=udp%3A%2F%2Fb&tr=udp%3A%2F%2Fc&tr=udp%3A%2F%2Fa&tr=udp://d'),
    })
  })

  it('sem btih, junta pelo título e não mistura trackers', async () => {
    expect(await prisma.torrent.findUnique({ where: { id: 12 } })).toMatchObject({
      infohash: null,
      magnet: 'magnet:?dn=x&tr=a',
      size: 50n,
      pubDate: day(1),
    })
  })

  it('não toca no magnet de quem estava sozinho', async () => {
    expect(await prisma.torrent.findUnique({ where: { id: 14 } })).toMatchObject({
      magnet: magnetOf(hashOf('6'), '&tr=a&tr=a'),
      size: 7n,
    })
  })

  it('calcula o mesmo infohash que o código', async () => {
    for (const row of await prisma.torrent.findMany()) expect(row.infohash).toBe(infohashOf(row.magnet))
  })

  it('guarda a tabela original no backup', async () => {
    const backup = await prisma.$queryRaw`SELECT title, magnet FROM "Torrent_backup_20261230" ORDER BY id`
    expect(backup).toEqual(LEGACY_ROWS.map(([title, magnet]) => ({ title, magnet })))
  })

  it('impede título repetido só entre linhas sem infohash', async () => {
    const data = { title: '[D] Sem hash', magnet: 'magnet:?dn=z', pubDate: day(1) }
    await expect(prisma.torrent.create({ data })).rejects.toMatchObject({ code: 'P2002' })
  })

  // The version still running between the migration and the deploy does not know the column.
  it('recusa magnet com btih sem infohash', async () => {
    const data = { title: 'Sem infohash', magnet: magnetOf(hashOf('7')), pubDate: day(1) }
    await expect(prisma.torrent.create({ data })).rejects.toThrow('Torrent_infohash_filled')
  })
})

describe('ExtractorRepository.save num Postgres real', () => {
  const save = (item: { title: string; link: string; term?: string; size?: number }) =>
    new ExtractorRepository(prisma as unknown as PrismaService).save({ ...item, date: day(9) })
  const scan = (digit: string) => ({ title: '[S] Sousou - 09', link: magnetOf(hashOf(digit), '&tr=a'), size: 10 })
  const search = (digit: string) => ({ ...scan(digit), link: magnetOf(hashOf(digit), '&tr=b'), term: 'Frieren' })
  const find = (digit: string) => prisma.torrent.findMany({ where: { infohash: hashOf(digit) } })

  it.each([
    ['Varredura depois Busca', 'a', [scan('a'), search('a')]],
    ['Busca depois Varredura', 'b', [search('b'), scan('b')]],
  ])('%s: uma linha, com termo no título e os dois trackers', async (_, digit, items) => {
    for (const item of items) await save(item)
    const rows = await find(digit)
    expect(rows).toEqual([expect.objectContaining({ title: 'Frieren [S] Sousou - 09', size: 10n })])
    expect(rows[0].magnet.match(/tr=\w/g)?.sort()).toEqual(['tr=a', 'tr=b'])
  })

  it('gravações simultâneas do mesmo torrent não falham nem duplicam', async () => {
    await Promise.all(Array.from({ length: 8 }, (_, i) => save(i % 2 ? scan('c') : search('c'))))
    expect(await find('c')).toEqual([expect.objectContaining({ title: 'Frieren [S] Sousou - 09' })])
  })
})
