import { parseTerms, planSplit, StoredRelease } from './plan'

const TERMS = parseTerms(`
Chuhai Lips: Canned Flavor of Married Women
Suicide Squad
Suicide Squad ISEKAI
Isekai Suicide Squad
Delicious in Dungeon
Dungeon Meshi
Frieren
Kanon (2006)
[Oshi no Ko]
`)

const HASH = 'a'.repeat(40)
const row = (title: string, dn = '', changes: Partial<StoredRelease> = {}): StoredRelease => ({
  id: 1,
  title,
  magnet: `magnet:?xt=urn:btih:${HASH}&dn=${encodeURIComponent(dn)}&tr=a`,
  infohash: HASH,
  pubDate: new Date('2026-01-01T00:00:00Z'),
  size: null,
  languageMarker: 'Legenda PT-BR',
  searchTerm: null,
  ...changes,
})
const splitOf = (title: string, dn?: string) => {
  const [change] = planSplit([row(title, dn)], TERMS).changes
  return change ? [change.searchTerm, change.title] : null
}

describe('parseTerms', () => {
  it('ignora linhas vazias e maiúsculas, e aceita o título do Sonarr sem o ano', () => {
    expect([...parseTerms('\n Foo \r\n\nBar (2006)\n')]).toEqual(['foo', 'bar (2006)', 'bar'])
  })
})

describe('planSplit', () => {
  it.each([
    [
      'Chuhai Lips: Canned Flavor of Married Women',
      '[ToonsHub] Chuhai Lips Canned Flavor of Married Women S01E02 1080p',
      'Chuhai Lips Canned Flavor of Married Women S01E02 1080p.mkv',
    ],
    ['suicide squad isekai', '[Erai-raws] Isekai Suicide Squad - 01 [1080p]', '[Erai-raws] Isekai Suicide Squad - 01'],
    ['Kanon', '[A] Kanon 2006 - 01', ''],
    ['[Oshi no Ko]', '[SubsPlease] Oshi no Ko - 01', ''],
    // Sonarr searches by absolute number too, so the term may end with the episode
    ['Frieren 05', '[A] Sousou no Frieren - 05', '[A] Sousou no Frieren - 05.mkv'],
    // No group in front: the torrent name shows where the original title starts
    ['Delicious in Dungeon', 'Dungeon Meshi S01E01 1080p', 'Dungeon.Meshi.S01E01.1080p.mkv'],
  ])('separa o termo conhecido "%s" de "%s"', (term, title, dn) => {
    expect(splitOf(`${term} ${title}`, dn)).toEqual([term, title])
  })

  it.each([
    ['termo desconhecido', 'Outra Série [A] Sousou - 01', ''],
    ['só o termo, que deixaria o título vazio', 'Frieren', 'Frieren'],
    ['termo que é pedaço de palavra', 'Frierenzinho [A] Sousou - 01', ''],
    ['título original que começa com o nome da série', 'Dungeon Meshi S01E01 1080p', 'Dungeon.Meshi.S01E01.1080p.mkv'],
    ['episódio depois do nome, com arquivo sem o nome', 'Frieren - 05 1080p', '05 1080p.mkv'],
    ['temporada depois do nome, com arquivo sem o nome', 'Frieren S01E05 1080p', 'S01E05 1080p.mkv'],
    ['sem grupo e sem dn que confirme', 'Delicious in Dungeon Dungeon Meshi S01E01', ''],
    ['colchete com qualidade, não grupo', 'Frieren [BD 1080p] Dual Audio', ''],
    ['só colchetes depois do nome', 'Frieren [Grupo][1080p]', ''],
    ['nome original com o grupo no meio', 'Frieren [Grupo] Completo', 'Frieren [Grupo] Completo'],
  ])('não separa: %s', (_, title, dn) => {
    expect(splitOf(title, dn)).toBeNull()
  })

  it('um magnet com dn malformado não derruba a migração', () => {
    const broken = row('Frieren [A] Sousou - 01', '', { magnet: 'magnet:?dn=%E0%A4%A' })
    expect(planSplit([broken], TERMS).changes).toHaveLength(1)
  })

  it('mantém o termo que já está na coluna', () => {
    const stored = row('Frieren [A] Sousou - 01', '', { searchTerm: 'Sousou no Frieren' })
    expect(planSplit([stored], TERMS).changes[0]).toMatchObject({
      title: '[A] Sousou - 01',
      searchTerm: 'Sousou no Frieren',
    })
  })

  it('aplicado de novo sobre o resultado, não muda nada', () => {
    const { changes } = planSplit([row('Frieren [A] Sousou - 01')], TERMS)
    expect(planSplit(changes, TERMS).changes).toEqual([])
  })

  it('com infohash, dois lançamentos podem ficar com o mesmo título', () => {
    const rows = [row('Frieren [A] Sousou - 01'), row('[A] Sousou - 01', '', { id: 2, infohash: 'b'.repeat(40) })]
    expect(planSplit(rows, TERMS)).toMatchObject({ changes: [{ id: 1 }], removedIds: [] })
  })

  it('sem infohash, junta os que ficaram com o mesmo título sem perder dado', () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n))
    const plain = { magnet: 'magnet:?dn=x', infohash: null }
    const rows = [
      row('[A] Sousou - 01', '', { ...plain, id: 3, size: 10n, pubDate: day(2), languageMarker: 'Legenda EN' }),
      row('Frieren [A] Sousou - 01', '', { ...plain, id: 7, size: 30n, pubDate: day(1) }),
    ]
    const { changes, removedIds } = planSplit(rows, TERMS)
    expect(removedIds).toEqual([7])
    expect(changes).toEqual([
      {
        ...rows[0],
        size: 30n,
        pubDate: day(1),
        languageMarker: 'Legenda PT-BR',
        searchTerm: 'Frieren',
      },
    ])
  })

  it('conta os que ficaram no formato "X [Grupo]", agrupados pelo começo', () => {
    const rows = ['Bar [A] b - 01', 'Foo [A] a - 01', 'Foo [A] a - 02', 'Frieren [A] c - 01', '[A] d'].map(
      (title, id) => row(title, '', { id })
    )
    expect(planSplit(rows, TERMS).leftovers).toEqual([
      { prefix: 'Foo', count: 2 },
      { prefix: 'Bar', count: 1 },
    ])
  })
})
