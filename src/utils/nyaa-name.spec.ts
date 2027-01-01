import { hasNyaaName, nameKey, namesForTerm, titlePattern, withSeriesTitle } from './nyaa-name'

const HITOZUMA = 'Hitozuma no Kuchibiru wa Kan Chuuhai no Aji ga Shite'
const CHUHAI = 'Chuhai Lips: Canned Flavor of Married Women'
const MERCENARY = 'Reborn as a Space Mercenary'
const MEZAMETARA = 'Mezametara Saikyou Soubi to Uchuusenmochi Datta node'

const chuhai = { name: HITOZUMA, seriesTitle: CHUHAI }

describe('nameKey', () => {
  it.each([
    ['Mezametara… Datta node, Ikkoda', 'mezametara datta node ikkoda'],
    ['Pokémon_Ação', 'pokemon acao'],
    ["Komi-san's  Foo!", 'komi sans foo'],
    ['?! [] ', ''],
  ])('ignora maiúsculas, acentos e pontuação: %s', (name, key) => {
    expect(nameKey(name)).toBe(key)
  })
})

describe('hasNyaaName', () => {
  it.each([
    ['[WF] Hitozuma no Kuchibiru wa Kan Chuuhai no Aji ga Shite - 01 [PT-BR]', HITOZUMA],
    ['HITOZUMA.NO.KUCHIBIRU.WA.KAN.CHUUHAI.NO.AJI.GA.SHITE.S01E05', HITOZUMA],
    ['[X] Pokemon: Sol & Lua - 01', 'Pokémon Sol Lua'],
    ['[X] Poke\u0301mon - 01', 'pokemon'],
    ['[X] Komi’s Foo - 01', 'komis foo'],
    ['[DBD-Raws][Foo Bar][01-12]', 'foo bar'],
    ['[X] 名前が長い - 01', '名前が長い'],
  ])('acha o nome inteiro em %s', (title, name) => {
    expect(hasNyaaName(title, name)).toBe(true)
  })

  it.each([
    ['dentro de outra palavra', '[X] Foobar - 01', 'Foo'],
    ['no fim de outra palavra', '[X] Barfoo - 01', 'Foo'],
    ['só parte do nome', '[X] Hitozuma no Kuchibiru - 01', HITOZUMA],
    ['com palavra no meio', '[X] Foo no Bar - 01', 'Foo Bar'],
    ['no grupo', '[Foo] Bar - 01', 'Foo'],
    ['metade no grupo', '[Foo] Bar - 01', 'Foo Bar'],
    ['metade entre colchetes', '[X] Foo [Bar]', 'Foo Bar'],
    ['nome sem letra nem número', '[X] Foo - 01', '!?'],
  ])('não acha %s', (_case, title, name) => {
    expect(hasNyaaName(title, name)).toBe(false)
  })
})

describe('withSeriesTitle', () => {
  it('troca só o nome e guarda o resto do título', () => {
    expect(withSeriesTitle(`[WF] ${HITOZUMA} - 01 [1080p][PT-BR]`, [chuhai])).toEqual({
      title: `[WF] ${CHUHAI} - 01 [1080p][PT-BR]`,
      seriesTitle: CHUHAI,
    })
  })

  it('troca o nome com outra pontuação, acentos e maiúsculas', () => {
    const names = [{ name: 'Ação Total', seriesTitle: 'Full Action' }]
    expect(withSeriesTitle('[X] ACAO: Total! - 03', names)?.title).toBe('[X] Full Action! - 03')
  })

  it('usa o nome mais longo, para não sobrar um pedaço dele', () => {
    const names = [
      { name: MEZAMETARA, seriesTitle: MERCENARY },
      { name: `${MEZAMETARA}, Ikkodate Mezashite`, seriesTitle: MERCENARY },
    ]
    const title = `[X] ${MEZAMETARA} Ikkodate Mezashite - 02`
    expect(withSeriesTitle(title, names)?.title).toBe(`[X] ${MERCENARY} - 02`)
  })

  it('não muda o título que já traz o nome do Sonarr', () => {
    const names = [{ name: 'Space Mercenary', seriesTitle: MERCENARY }]
    expect(withSeriesTitle(`[X] ${MERCENARY} - 02`, names)).toBeUndefined()
    expect(withSeriesTitle(`[X] ${CHUHAI} (${HITOZUMA}) - 02`, [chuhai])).toBeUndefined()
  })

  it('troca quando o nome do Sonarr é só um pedaço do Nome no Nyaa', () => {
    const names = [{ name: 'Katekyo Hitman Reborn', seriesTitle: 'Reborn' }]
    expect(withSeriesTitle('[X] Katekyo Hitman Reborn! - 02', names)?.title).toBe('[X] Reborn! - 02')
  })

  it('não interpreta $ do nome do Sonarr', () => {
    expect(withSeriesTitle('[X] Foo - 02', [{ name: 'Foo', seriesTitle: "A$& $' B" }])?.title).toBe("[X] A$& $' B - 02")
  })

  it('devolve undefined sem nenhum nome no título', () => {
    expect(withSeriesTitle('[X] Frieren - 01', [chuhai])).toBeUndefined()
  })
})

describe('namesForTerm', () => {
  const names = [chuhai, { name: 'Fu', seriesTitle: 'Foo' }, { name: 'Fu Dois', seriesTitle: 'Foo 2' }]

  it.each([
    [CHUHAI, [HITOZUMA]],
    ['chuhai lips canned flavor of married women', [HITOZUMA]],
    // Sonarr searches anime as "<series> <absolute episode>".
    [`${CHUHAI} 03`, [HITOZUMA]],
    ['Foo 2', ['Fu Dois']],
    ['Foo 03', ['Fu']],
    ['Chuhai Lips', []],
    ['Foo Bar', []],
  ])('%s', (term, expected) => {
    expect(namesForTerm(term, names).map(({ name }) => name)).toEqual(expected)
  })
})

describe('titlePattern', () => {
  it.each([
    ['Foo, Bar', '%foo%bar%'],
    ['100% Foo_Bar', '%100%foo%bar%'],
    // The database may not lower these letters, so they match anything here.
    ['Жук Foo', '%foo%'],
    ['名前', '%名前%'],
  ])('%s', (name, pattern) => {
    expect(titlePattern(name)).toBe(pattern)
  })
})
