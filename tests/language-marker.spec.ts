import { markerOfTrustedTitle } from '../src/utils/language-marker'
import { createThrowawayDatabase } from './helpers/throwaway-database'

const MIGRATION = '20261231120000_language_marker'
const MIGRATION_FILE = `prisma/migrations/${MIGRATION}/migration.sql`

const TITLES: [string, string][] = [
  ['[WF] Tensei shitara Ken deshita (S02E11) [1080p][PT-BR]', 'Legenda PT-BR'],
  // Every row was accepted for having pt-BR, even when only the description said so
  ['[SubsPlease] Foo - 01 (1080p)', 'Legenda PT-BR'],
  ['Foo - 01 [Multi-Audio] [PT-BR]', 'Legenda PT-BR'],
  ['Foo - 01 Dual.Audio.PT-BR', 'Legenda PT-BR'],
  ['Foo - 01 (English Dub) [PT-BR Subs]', 'Legenda PT-BR'],
  ['Foo - 01 [Audio JPN Legendas PT-BR]', 'Legenda PT-BR'],
  ['Foo - 01 [English audio PT-BR subs]', 'Legenda PT-BR'],
  ['Inazuma Eleven S01 (KIDS | audio JPN ESP-LA PT-BR | sub ESP-LA)', 'Dublado PT-BR'],
  ['Foo - 02 Dublado', 'Dublado PT-BR'],
  ['Foo_-_03_DUBLADO_[1080p]', 'Dublado PT-BR'],
  ['Foo - 04 [Dub PT-BR]', 'Dublado PT-BR'],
  ['Foo - 05 (Dub) (PORTUGUÊS)', 'Dublado PT-BR'],
  ['Foo - 06 [PT-BR Dub + PT-BR Subs]', 'Dublado PT-BR'],
  ['Foo - 07 [ÁUDIO: Japonês, Português]', 'Dublado PT-BR'],
  ['Foo - 08 [PT(BR) Audio]', 'Dublado PT-BR'],
]

let database: Awaited<ReturnType<typeof createThrowawayDatabase>>
let prisma: typeof database.prisma

/** Writes as the app version before the marker does: it does not know the column. */
const insertAsOldVersion = (title: string) =>
  prisma.$executeRaw`INSERT INTO "Torrent" (title, magnet, "pubDate") VALUES (${title}, 'magnet:?dn=a', now())`
const markers = async () =>
  (await prisma.torrent.findMany({ orderBy: { id: 'asc' } })).map((row) => [row.title, row.languageMarker])
const groups = async () => (await prisma.englishGroups.findMany({ orderBy: { id: 'asc' } })).map(({ tag }) => tag)

beforeAll(async () => {
  database = await createThrowawayDatabase('language_marker')
  prisma = database.prisma
  database.deployBefore(MIGRATION)
  for (const [title] of TITLES) await insertAsOldVersion(title)
  database.deployAll()
})

afterAll(() => database?.drop())

describe('migração do Marcador de idioma', () => {
  it('preenche os lançamentos antigos', async () => {
    expect(await markers()).toEqual(TITLES)
  })

  it('dá o mesmo marcador que o código', () => {
    expect(TITLES.map(([title]) => [title, markerOfTrustedTitle(title)])).toEqual(TITLES)
  })

  it('cria os grupos EN iniciais', async () => {
    expect(await groups()).toEqual(['SubsPlease', 'Erai-raws', 'ToonsHub', 'VARYG', 'EMBER', 'ASW', 'Judas'])
  })

  it('pode rodar de novo: preenche o que a versão antiga gravou e não desfaz o que mudou', async () => {
    await prisma.torrent.updateMany({ where: { title: TITLES[0][0] }, data: { languageMarker: 'Legenda EN' } })
    await prisma.englishGroups.delete({ where: { tag: 'Judas' } })
    await insertAsOldVersion('Bar - 01 Dublado')

    database.runFile(MIGRATION_FILE)

    expect(await markers()).toEqual([
      [TITLES[0][0], 'Legenda EN'],
      ...TITLES.slice(1),
      ['Bar - 01 Dublado', 'Dublado PT-BR'],
    ])
    expect(await groups()).not.toContain('Judas')
  })
})
