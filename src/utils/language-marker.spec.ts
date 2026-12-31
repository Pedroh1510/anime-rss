import { createLanguageClassifier, markerOfTrustedTitle, strongestMarker, titleWithMarker } from './language-marker'

// Tags and groups as they are in production.
const RULES = {
  acceptedTags: [
    'portuguese(brazil)',
    'pt(br)',
    'portuguese (brazilian)',
    'portuguese[br]',
    'por-br',
    'pt-bt',
    'pt-br',
    'portuguese',
    'Portuguese(Brazil)',
    'Brazilian',
  ],
  englishGroups: ['SubsPlease', 'Erai-raws', 'ToonsHub', 'VARYG', 'EMBER', 'ASW', 'Judas'],
}
const { classify, isDubUnconfirmed } = createLanguageClassifier(RULES)

describe('classify pelo título', () => {
  it.each([
    ['[SubsPlease] Monster Eater - 12 (1080p)', 'Legenda EN'],
    ['Monster Eater S01E12 1080p CR WEB-DL AAC2.0 H.264-VARYG (Mashoku, Multi-Subs)', 'Legenda EN'],
    ['Monster Eater S01E12 1080p WEB-DL H.264-VARYG', 'Legenda EN'],
    ['[Erai-raws] Foo - 01 [1080p]', 'Legenda EN'],
    ['[X] Foo - 01 [ENG]', 'Legenda EN'],
    ['[X] Foo - 01 (English Subbed)', 'Legenda EN'],
    ['[X] Foo - 01 [Multiple Subtitle]', 'Legenda EN'],
    ['[X] Foo - 01 RAW', null],
    ['[X] Foo - 01 VOSTFR', null],
    ['[X] Foo - 01 VOSTFR [ENG]', 'Legenda EN'],
    // Words that only contain a sign, or a series named like a group
    ['[X] Avengers Engage - 01', null],
    ['[X] The Last Ember - 01', null],
    ['[WF] Tensei shitara Ken deshita (S02E11) [1080p][PT-BR]', 'Legenda PT-BR'],
    ['[SubsPlease] Foo - 01 [Multi-Subs][PT-BR]', 'Legenda PT-BR'],
    ['Foo - 01 legendado em portugues', 'Legenda PT-BR'],
    ['Foo - 01 LEGENDADO EM PORTUGUÊS', 'Legenda PT-BR'],
    ['Foo - 01 (Brazilian)', 'Legenda PT-BR'],
    ['Inazuma Eleven S01 1080p (KIDS | audio JPN ESP-LA PT-BR | sub ESP-LA)', 'Dublado PT-BR'],
    ['Foo - 01 Dublado', 'Dublado PT-BR'],
    ['Foo_-_01_DUBLADO_[1080p]', 'Dublado PT-BR'],
    ['Foo - 01 Legendado e Dublado [PT-BR]', 'Dublado PT-BR'],
    ['Foo - 01 [Dub PT-BR]', 'Dublado PT-BR'],
    ['Foo - 01 (Dub) (Português)', 'Dublado PT-BR'],
    ['Foo - 01 [PT-BR Dub + PT-BR Subs]', 'Dublado PT-BR'],
    ['Foo - 01 [Áudio: Japonês, Português]', 'Dublado PT-BR'],
    ['Foo - 01 [PT-BR Audio]', 'Dublado PT-BR'],
    // Portuguese is said to be the subtitle
    ['Foo - 01 (English Dub) [PT-BR Subs]', 'Legenda PT-BR'],
    ['Foo - 01 [Audio JPN Legendas PT-BR]', 'Legenda PT-BR'],
    ['Foo - 01 [English audio PT-BR subs]', 'Legenda PT-BR'],
    // Nothing says whether Portuguese is the audio or the subtitle
    ['Foo - 01 [Multi-Audio] [PT-BR]', 'Legenda PT-BR'],
    ['Foo - 01 Dual Audio PT-BR', 'Legenda PT-BR'],
  ])('%s → %s', (title, marker) => {
    expect(classify(title)).toBe(marker)
  })

  it.each(RULES.acceptedTags)('a tag aceita %s nunca vira Legenda EN', (tag) => {
    expect(classify(`[SubsPlease] Foo - 01 [Multi-Subs] ${tag.toUpperCase()}`)).toBe('Legenda PT-BR')
  })

  it('compara as tags e os grupos do banco sem acento e sem maiúscula', () => {
    const custom = createLanguageClassifier({ acceptedTags: ['Língua Lusa'], englishGroups: ['Équipe'] })
    expect(custom.classify('Foo LINGUA LUSA')).toBe('Legenda PT-BR')
    expect(custom.classify('[equipe] Foo')).toBe('Legenda EN')
  })
})

describe('classify com a descrição', () => {
  const TITLE = '[X] Foo - 01'

  it.each([
    [TITLE, '**Subtitles:** English, Portuguese**(Brazil)**', 'Legenda PT-BR'],
    [TITLE, 'Subtitles: English\nSubtitles: Português', 'Legenda PT-BR'],
    [TITLE, 'Subtitles: English, Thai', 'Legenda EN'],
    [TITLE, 'Audio: English | Subtitles: French', null],
    [TITLE, 'Subtitles: French\nWatch it in English', null],
    [TITLE, '**Áudio:** Japonês, Português\nSubtitles: English', 'Dublado PT-BR'],
    [TITLE, '| Audio | Japanese, Portuguese(Brazil) |', 'Dublado PT-BR'],
    [TITLE, 'Audio: Japanese | Subtitles: English, PT-BR', 'Legenda PT-BR'],
    [TITLE, 'Multi-audio release with PT-BR subtitles', 'Legenda PT-BR'],
    // Accepted before the marker existed, so it must stay accepted
    [TITLE, 'Comes with audio in portuguese and english subtitles', 'Legenda PT-BR'],
    ['[SubsPlease] Foo - 01 [Multi-Subs]', 'Subtitles: Brazilian, English', 'Legenda PT-BR'],
    ['Foo [Multi-Audio][PT-BR]', 'Audio: Japanese, Portuguese', 'Dublado PT-BR'],
    ['Foo [Multi-Audio][PT-BR]', 'Audio: Japanese, English', 'Legenda PT-BR'],
  ])('%s + %j → %s', (title, description, marker) => {
    expect(classify(title, description)).toBe(marker)
  })
})

describe('classify de lançamento "OV" (vídeo original, sem faixa de legenda)', () => {
  it.each([
    ['[ToonsHub] Chuhai Lips - S01E06 1080p OV WEB-DL', null],
    ['[ToonsHub] Chuhai Lips - S01E06 1080p OV WEB-DL (English-Sub)', null],
    ['[X] Foo_-_01_OV_[ENG]', null],
    ['[ToonsHub] Foo - 01 OV (MSubs)', 'Legenda EN'],
    ['[ToonsHub] Foo - 01 OV (M-Subs)', 'Legenda EN'],
    ['[X] Foo - 01 OV (Multi-Subs)', 'Legenda EN'],
    ['[ToonsHub] Foo - 01 OV [PT-BR]', 'Legenda PT-BR'],
    ['[ToonsHub] Foo - 01 OV Dublado', 'Dublado PT-BR'],
    // "OV" only inside another word
    ['[ToonsHub] Foo OVA - 01', 'Legenda EN'],
    ['[ToonsHub] Love Movie - 01', 'Legenda EN'],
  ])('%s → %s', (title, marker) => {
    expect(classify(title)).toBe(marker)
  })

  it.each([
    ['Subtitles: English', null],
    ['Subtitles: English, Portuguese(Brazil)', 'Legenda PT-BR'],
  ])('com a descrição %j → %s', (description, marker) => {
    expect(classify('[ToonsHub] Foo - 01 OV', description)).toBe(marker)
  })
})

it.each([
  ['Foo [Multi-Audio][PT-BR]', true],
  ['Foo Dual.Audio Português', true],
  ['Foo [Dual Audio] Dublado', false],
  ['Foo [Dual Audio]', false],
  ['Foo [PT-BR]', false],
])('isDubUnconfirmed(%s) → %s', (title, expected) => {
  expect(isDubUnconfirmed(title)).toBe(expected)
})

it.each([
  ['[SubsPlease] Foo - 01', 'Legenda PT-BR'],
  ['Foo - 01 Dublado', 'Dublado PT-BR'],
])('markerOfTrustedTitle(%s) → %s, sem nunca dar Legenda EN', (title, marker) => {
  expect(markerOfTrustedTitle(title)).toBe(marker)
})

it.each([
  ['Legenda EN', 'Legenda PT-BR', 'Legenda PT-BR'],
  ['Legenda PT-BR', 'Legenda EN', 'Legenda PT-BR'],
  ['Dublado PT-BR', 'Legenda PT-BR', 'Dublado PT-BR'],
  [null, 'Legenda EN', 'Legenda EN'],
] as const)('strongestMarker(%s, %s) → %s', (stored, incoming, expected) => {
  expect(strongestMarker(stored, incoming)).toBe(expected)
})

it('titleWithMarker põe o marcador no fim, e nada quando não há', () => {
  const title = '[SubsPlease] Foo - 12 (1080p)'
  expect(titleWithMarker({ title, languageMarker: 'Legenda EN' })).toBe('[SubsPlease] Foo - 12 (1080p) [Legenda EN]')
  expect(titleWithMarker({ title, languageMarker: null })).toBe(title)
})
