import { adjustedTitle } from './feed-title'

const ERAI_TAGS = '[1080p][BATCH][Multiple Subtitle] [ENG][POR-BR][SPA-LA]'
const ANIME_TIME_TAGS = '[NF] [Dual Audio] [1080p][HEVC 10bit x265][AAC][Multi Sub] [Batch]'
const OGRE = 'Hanma Baki Son of Ogre'

describe('adjustedTitle', () => {
  it.each([
    [
      OGRE,
      `[Erai-raws] Hanma Baki - Son of Ogre 2 - 01 ~ 27 ${ERAI_TAGS}`,
      `[Erai-raws] Hanma Baki - Son of Ogre S02E01-E27 ${ERAI_TAGS}`,
    ],
    [
      OGRE,
      '[CameEsp] Hanma Baki - Son of Ogre 2 - (14-27) [1080p][ESP-ENG][mkv]',
      '[CameEsp] Hanma Baki - Son of Ogre S02E14-E27 [1080p][ESP-ENG][mkv]',
    ],
    [
      OGRE,
      '[EMBER] Hanma Baki: Son of Ogre (2023) (Season 2 | Part 01) [1080p] [Dual Audio HEVC WEBRip DDP] (Baki Hanma 2nd Season | The Boy Fascinating the Fighting God 2) (Batch)',
      '[EMBER] Hanma Baki: Son of Ogre S02 Part 01 (2023) [1080p] [Dual Audio HEVC WEBRip DDP] (Baki Hanma 2nd Season | The Boy Fascinating the Fighting God 2) (Batch)',
    ],
    [
      OGRE,
      '[Abystoma] Hanma Baki: Son of Ogre 2nd Season (WEB 720p) [Dual Audio]',
      '[Abystoma] Hanma Baki: Son of Ogre S02 (WEB 720p) [Dual Audio]',
    ],
    [
      OGRE,
      'Hanma Baki - Son Of Ogre - Season 02 [2023] 1080p NF WebRip x265 DDP 5.1 Kira [SEV]',
      'Hanma Baki - Son Of Ogre S02 [2023] 1080p NF WebRip x265 DDP 5.1 Kira [SEV]',
    ],
    [
      OGRE,
      '[Initiated] Hanma Baki - Son of Ogre S2 [1080p] [JP Audio] [EN Subs]',
      '[Initiated] Hanma Baki - Son of Ogre S02 [1080p] [JP Audio] [EN Subs]',
    ],
    [
      'Baki Hanma',
      `[Anime Time] Baki Hanma Season 02 (Part 1) ${ANIME_TIME_TAGS} (Hanma Baki: Son of Ogre 2nd Season)`,
      `[Anime Time] Baki Hanma S02 (Part 1) ${ANIME_TIME_TAGS} (Hanma Baki: Son of Ogre 2nd Season)`,
    ],
    [
      'Tantei wa Mou, Shindeiru.',
      '[Erai-raws] Tantei wa Mou, Shindeiru Season 2 - 13 [1080p CR WEBRip HEVC AAC][MultiSub][C1A6FBC1]',
      '[Erai-raws] Tantei wa Mou, Shindeiru S02E13 [1080p CR WEBRip HEVC AAC][MultiSub][C1A6FBC1]',
    ],
    ['Foo!', '[X] Foo! 3 - 05v2 [1080p]', '[X] Foo! S03E05v2 [1080p]'],
    ['Foo', '[X] Foo 2 [1080p][Batch]', '[X] Foo S02 [1080p][Batch]'],
    ['Foo', '[X] Foo (S2) [1080p]', '[X] Foo S02 [1080p]'],
    ['Foo', 'Foo 11th Season 1080p', 'Foo S11 1080p'],
    ['Foo', '[X] Foo Season 2 - 13.5 [1080p]', '[X] Foo S02 - 13.5 [1080p]'],
    ['Foo (2023)', '[X] Foo (2023) Season 2 - 01', '[X] Foo (2023) S02E01'],
  ])('com o termo "%s", "%s" sai com a temporada em SNN', (term, title, expected) => {
    expect(adjustedTitle(title, term)).toBe(expected)
  })

  it.each([
    [
      'já traz SNN',
      'Baki Hanma',
      'Baki Hanma S02 1080p NF WEB-DL DDP5.1 H 264-VARYG (Hanma Baki: Son of Ogre 2nd Season)',
    ],
    ['já traz SNN', 'Baki Hanma', 'Baki Hanma Season 1 S01 1080p Dual Audio NF WEBRip AAC5.1 x264-Rapta'],
    ['já traz SNNENN', 'Foo', '[X] Foo 2nd Season S02E05 [1080p]'],
    ['já traz NxNN', 'Foo', '[X] Foo Season 2 2x05 [1080p]'],
    ['sem temporada', OGRE, '[GST] Hanma Baki: Son of Ogre - (01-12) [720p][Multi-Subs] (Baki Hanma)'],
    ['sem temporada', OGRE, '[Erai-raws] Hanma Baki - Son of Ogre - 01 ~ 12 [1080p][Multiple Subtitle]'],
    ['número é volume', 'Hanma Baki', '[WFP public version] HANMA BAKI 13 son of ogre vol 13.zip.zip'],
    ['número é volume', 'Hanma Baki', '[wild fang project]Hanma baki 8-9  deluxe edition.zip'],
    ['episódio depois do traço', 'Foo', '[X] Foo - 02 [1080p]'],
    ['episódio sem zero depois do traço', 'Foo', '[X] Foo - 2 [1080p][Batch]'],
    ['episódio sem traço', 'Foo', '[X] Foo 02 [1080p]'],
    ['episódio sem traço, com batch', 'Foo', '[X] Foo 12 [1080p][Batch]'],
    ['faixa de episódios', 'Foo', '[X] Foo 10 - 20 [1080p]'],
    ['número solto sem indício', 'Foo', '[X] Foo 2 [1080p]'],
    ['nome termina em número', 'Mob Psycho 100', '[X] Mob Psycho 100 - 05 [1080p]'],
    ['nome termina em número', 'Mob Psycho', '[X] Mob Psycho 100 - 05 [1080p]'],
    ['nome termina em número', 'Kaiju No. 8', '[X] Kaiju No. 8 - 05 [1080p]'],
    ['nome termina em número', '86', '[X] 86 - 05 [1080p]'],
    ['várias temporadas', 'Foo', '[X] Foo Season 1-3 [1080p]'],
    ['várias temporadas', 'Foo', '[X] Foo Season 1 + 2 [1080p]'],
    ['várias temporadas', 'Foo', '[X] Foo S1-S3 [1080p]'],
    ['não começa pelo termo', 'Ogre', '[X] Son of Ogre 2 - 05 [1080p]'],
    ['termo é só o começo de uma palavra', 'Foo', '[X] Foobar 2 - 05 [1080p]'],
    ['termo sem letras', '!!!', '[X] Foo 2 - 05 [1080p]'],
    ['sem termo', undefined, '[X] Foo Season 2 - 13 [1080p]'],
  ])('%s: com o termo "%s", "%s" não muda', (_, term, title) => {
    expect(adjustedTitle(title, term)).toBe(title)
  })

  it('sem termo, mantém a conversão de "2nd Season - 05"', () => {
    expect(adjustedTitle('[X] Foo 2nd Season - 05', undefined)).toBe('[X] Foo  - 2x05')
  })
})
