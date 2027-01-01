import { normalizeText } from './language-marker'

/** Nome no Nyaa: a name of the series in the releases, and the name of the same series in Sonarr. */
export interface SeriesName {
  name: string
  seriesTitle: string
}

interface Range {
  start: number
  end: number
}

// An apostrophe does not split the word: "Komi's" is the same as "Komis".
const WORDS = /[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*/gu
const APOSTROPHES = /['’]/g
const FIRST_GROUP = /^\s*\[[^\]]*\]/
const BRACKET = /[[\]]/
const ABSOLUTE_EPISODE = / \d{1,4}$/

const wordKey = (word: string) => normalizeText(word).replace(APOSTROPHES, '')

/** Words of the text as they are compared, with their place in it. */
function wordsOf(text: string): (Range & { key: string })[] {
  return [...text.matchAll(WORDS)]
    .map((match) => ({ key: wordKey(match[0]), start: match.index, end: match.index + match[0].length }))
    .filter(({ key }) => key)
}

/**
 * The name as it is compared: without case, accents or punctuation. Empty when it has no letter nor number.
 * @example nameKey('Ação: Total!') // 'acao total'
 */
export function nameKey(name: string): string {
  return wordsOf(name)
    .map(({ key }) => key)
    .join(' ')
}

/** Every place where the whole name is in the title, outside the release group and never across a bracket. */
function findName(title: string, name: string): Range[] {
  const nameWords = wordsOf(name)
  if (!nameWords.length) return []
  const groupEnd = FIRST_GROUP.exec(title)?.[0].length ?? 0
  const words = wordsOf(title).filter(({ start }) => start >= groupEnd)

  return words.flatMap(({ start }, index) => {
    const candidate = words.slice(index, index + nameWords.length)
    if (candidate.length < nameWords.length) return []
    if (candidate.some(({ key }, position) => key !== nameWords[position].key)) return []
    const crossesBracket = candidate.some(
      (word, position) => position > 0 && BRACKET.test(title.slice(candidate[position - 1].end, word.start))
    )
    return crossesBracket ? [] : [{ start, end: candidate[candidate.length - 1].end }]
  })
}

/**
 * True when the title has the whole name, word by word.
 * @example hasNyaaName('[X] Foobar - 01', 'Foo') // false
 */
export function hasNyaaName(title: string, name: string): boolean {
  return findName(title, name).length > 0
}

/**
 * Puts the Sonarr name in place of the Nome no Nyaa, the longest one in the title. Undefined when the title has none of
 * them, or already has the Sonarr name somewhere else.
 * @example withSeriesTitle('[X] Fu - 01', [{ name: 'Fu', seriesTitle: 'Foo' }]) // { title: '[X] Foo - 01', seriesTitle: 'Foo' }
 */
export function withSeriesTitle(
  title: string,
  names: SeriesName[]
): { title: string; seriesTitle: string } | undefined {
  const longestFirst = [...names].sort((a, b) => nameKey(b.name).length - nameKey(a.name).length)
  for (const { name, seriesTitle } of longestFirst) {
    const [found] = findName(title, name)
    if (!found) continue
    const isInsideFound = ({ start, end }: Range) => start >= found.start && end <= found.end
    if (!findName(title, seriesTitle).every(isInsideFound)) continue
    return { title: `${title.slice(0, found.start)}${seriesTitle}${title.slice(found.end)}`, seriesTitle }
  }
  return undefined
}

/**
 * Names of the series that Sonarr is searching for. The term may end with the absolute episode, as Sonarr does for
 * anime, unless there is a series with exactly that name ("Foo 2").
 * @example namesForTerm('Foo 03', [{ name: 'Fu', seriesTitle: 'Foo' }]) // [{ name: 'Fu', seriesTitle: 'Foo' }]
 */
export function namesForTerm<T extends SeriesName>(term: string, names: T[]): T[] {
  const ofSeries = (key: string) => names.filter(({ seriesTitle }) => nameKey(seriesTitle) === key)
  const termKey = nameKey(term)
  const exact = ofSeries(termKey)
  return exact.length ? exact : ofSeries(termKey.replace(ABSOLUTE_EPISODE, ''))
}

/**
 * LIKE pattern, for a title without accents or apostrophes, that finds at least every title hasNyaaName accepts.
 * @example titlePattern('Foo, Bar') // '%foo%bar%'
 */
export function titlePattern(name: string): string {
  // Depending on its locale, the database only ignores the case of ASCII letters, so the others match anything.
  const withoutCasedLetters = nameKey(name).replace(/\P{ASCII}/gu, (char) =>
    char.toUpperCase() === char.toLowerCase() ? char : '%'
  )
  return `%${withoutCasedLetters.replaceAll(' ', '%')}%`.replace(/%+/g, '%')
}
