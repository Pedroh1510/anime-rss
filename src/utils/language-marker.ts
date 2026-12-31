/** What a Lançamento offers in Portuguese or English; the text goes to Sonarr as it is, so custom formats match it. */
export type LanguageMarker = 'Legenda PT-BR' | 'Legenda EN' | 'Dublado PT-BR'

export interface LanguageRules {
  /** Any of these in the title or in the subtitle line means pt-BR. */
  acceptedTags: string[]
  /** Release groups that always subtitle in English. */
  englishGroups: string[]
}

const DUBBED: LanguageMarker = 'Dublado PT-BR'
const PORTUGUESE: LanguageMarker = 'Legenda PT-BR'
const ENGLISH: LanguageMarker = 'Legenda EN'
const WEAKEST_TO_STRONGEST: (LanguageMarker | null)[] = [null, ENGLISH, PORTUGUESE, DUBBED]

// The patterns read text that went through normalizeText. The title ones are copied in the SQL of the migration
// 20261231120000_language_marker; tests/language-marker.spec.ts checks that both give the same answer.
const word = (pattern: string) => `(?<![a-z0-9])(?:${pattern})(?![a-z0-9])`
const GAP = '[ .:)-]*'
const PT = word('pt[ .(-]?br|pt-bt|por-br|portugues[a-z]*|brazilian')
const DUB = word('dub(?:s|bed)?')
const SUBTITLE = '(?:sub|legenda)'
const SEVERAL_AUDIOS = '(?:dual|multi|triple|quad)[ .-]*audios?'

const PT_PATTERN = new RegExp(PT)
const DUB_PATTERN = new RegExp(DUB)
const DUBLADO_PATTERN = new RegExp(word('dublado'))
const PT_DUB_PATTERN = new RegExp(`${DUB}${GAP}${PT}(?!${GAP}${SUBTITLE})|${PT}${GAP}${DUB}`)
const PT_SUBTITLE_PATTERN = new RegExp(`${PT}${GAP}${SUBTITLE}|${SUBTITLE}[a-z]*${GAP}${PT}`)
const PT_AUDIO_PATTERN = new RegExp(
  `${word('audios?')}(?:(?!${SUBTITLE})[^()\\[\\]{}|])*${PT}(?!${GAP}${SUBTITLE})` +
    `|${PT}${GAP}${word('audios?')}(?= *(?:$|[()\\[\\]{}|,+/&]))`
)
const SEVERAL_AUDIOS_PATTERN = new RegExp(SEVERAL_AUDIOS)
const SEVERAL_AUDIOS_GLOBAL = new RegExp(SEVERAL_AUDIOS, 'g')
const ENGLISH_PATTERN = new RegExp(word('eng|english'))
const MULTI_SUBS_PATTERN = new RegExp(word('multi(?:ple)?[ .-]*sub(?:s|bed|titles?)?'))
// "OV" (original video) has no subtitle track, unless the title also says it has several.
const ORIGINAL_VIDEO_PATTERN = new RegExp(word('ov'))
const MSUBS_PATTERN = new RegExp(word('m[ .-]?subs?'))

const SUBTITLE_LINE_PATTERN = /subtitle|legenda/
// "Audio: ...", "| Audio | ..." or "Dual-Audio: ..."; prose that only mentions audio is not an audio line.
const AUDIO_LINE_PATTERN = /(?:^[^a-z0-9]*audio|audio[^:|=]{0,20}[:|=])(?:(?!sub|legenda).)*/
const AUDIO_PART_PATTERN = /audio(?:(?!sub|legenda).)*/g

/** Without accents or case, so "portugues" is "Português"; "_" becomes a space, as in some release names. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll('_', ' ')
}

export type LanguageClassifier = ReturnType<typeof createLanguageClassifier>

function hasDubSign(normalizedTitle: string): boolean {
  if (DUBLADO_PATTERN.test(normalizedTitle) || PT_DUB_PATTERN.test(normalizedTitle)) return true
  // "Dual Audio PT-BR" does not say that Portuguese is one of the audios.
  if (PT_AUDIO_PATTERN.test(normalizedTitle.replace(SEVERAL_AUDIOS_GLOBAL, ''))) return true
  return (
    DUB_PATTERN.test(normalizedTitle) && PT_PATTERN.test(normalizedTitle) && !PT_SUBTITLE_PATTERN.test(normalizedTitle)
  )
}

function isUnsubtitled(normalizedTitle: string): boolean {
  const hasSeveralSubtitles = MULTI_SUBS_PATTERN.test(normalizedTitle) || MSUBS_PATTERN.test(normalizedTitle)
  return ORIGINAL_VIDEO_PATTERN.test(normalizedTitle) && !hasSeveralSubtitles
}

/**
 * True for an "OV" title without multi-subs: it is never Legenda EN, whatever its group or an "English-Sub" says.
 * @example isUnsubtitledOriginal('[ToonsHub] Foo - 01 OV') // true
 */
export function isUnsubtitledOriginal(title: string): boolean {
  return isUnsubtitled(normalizeText(title))
}

function groupPattern(group: string): RegExp {
  // "[Group]", "(Group)" or "-Group"; anywhere else it may be a word of the series name.
  return new RegExp(`[[(-]${normalizeText(group).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`)
}

/**
 * Builds the classifier for the tags and groups stored in the database. Everything is compared without accents or case.
 * @example createLanguageClassifier(rules).classify('[SubsPlease] Foo - 12 (1080p)') // 'Legenda EN'
 */
export function createLanguageClassifier({ acceptedTags, englishGroups }: LanguageRules) {
  const tags = acceptedTags.map(normalizeText)
  const groups = englishGroups.filter((group) => group.trim()).map(groupPattern)
  const isPortuguese = (text: string) => PT_PATTERN.test(text) || tags.some((tag) => text.includes(tag))

  return {
    /** True when the text names pt-BR, by an accepted tag or by the usual spellings. */
    isPortuguese: (text: string): boolean => isPortuguese(normalizeText(text)),

    /** Marker by the title and, when it was read, the Nyaa description; null when neither shows pt-BR nor English. */
    classify(title: string, description = ''): LanguageMarker | null {
      const text = normalizeText(title)
      const lines = normalizeText(description).replaceAll('*', '').split('\n')
      const audioLines = lines.map((line) => AUDIO_LINE_PATTERN.exec(line)?.[0] ?? '')
      const subtitleLines = lines.filter((line) => SUBTITLE_LINE_PATTERN.test(line))

      if (hasDubSign(text) || audioLines.some(isPortuguese)) return DUBBED
      if (isPortuguese(text) || subtitleLines.some(isPortuguese)) return PORTUGUESE
      if (isUnsubtitled(text)) return null
      const isEnglish =
        ENGLISH_PATTERN.test(text) ||
        MULTI_SUBS_PATTERN.test(text) ||
        groups.some((group) => group.test(text)) ||
        subtitleLines.some((line) => ENGLISH_PATTERN.test(line.replace(AUDIO_PART_PATTERN, '')))
      return isEnglish ? ENGLISH : null
    },

    /** True when the title has several audios and pt-BR, and only the audio line can tell if it is dubbed. */
    isDubUnconfirmed(title: string): boolean {
      const text = normalizeText(title)
      return SEVERAL_AUDIOS_PATTERN.test(text) && isPortuguese(text) && !hasDubSign(text)
    },
  }
}

/**
 * Marker of a Lançamento already known to be in Portuguese (added by hand, imported, or older than the marker).
 * @example markerOfTrustedTitle('[SubsPlease] Foo - 01') // 'Legenda PT-BR'
 */
export function markerOfTrustedTitle(title: string): LanguageMarker {
  return hasDubSign(normalizeText(title)) ? DUBBED : PORTUGUESE
}

/** Turns stored or imported text into a marker; null when it is not one. */
export function parseLanguageMarker(text: string | null | undefined): LanguageMarker | null {
  return WEAKEST_TO_STRONGEST.find((marker) => marker !== null && marker === text) ?? null
}

/** Two sightings of one Lançamento: a poorer description never takes pt-BR or the dub away. */
export function strongestMarker(stored: string | null, incoming: LanguageMarker | null): LanguageMarker | null {
  const known = parseLanguageMarker(stored)
  return WEAKEST_TO_STRONGEST.indexOf(known) > WEAKEST_TO_STRONGEST.indexOf(incoming) ? known : incoming
}

/** True for both markers with Portuguese, audio or subtitle. */
export function isPortugueseMarker(marker: string | null | undefined): boolean {
  return marker === PORTUGUESE || marker === DUBBED
}

/**
 * Title as Sonarr reads it. The marker goes at the end: at the start Sonarr would take it for the release group.
 * @example titleWithMarker({ title: 'Foo - 12', languageMarker: 'Legenda EN' }) // 'Foo - 12 [Legenda EN]'
 */
export function titleWithMarker({ title, languageMarker }: { title: string; languageMarker?: string | null }): string {
  return languageMarker ? `${title} [${languageMarker}]` : title
}
