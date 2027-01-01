/**
 * Term to look for the series by; undefined when there is none. Cuts from the season on, since Sonarr filters episodes.
 * @example seriesTerm('One Piece S01 - 05') // 'One Piece'
 */
export function seriesTerm(query: string | undefined): string | undefined {
  return query?.replace(/ [sS]\d{1,}(.*)/g, '').trim() || undefined
}

/**
 * Rewrites "2nd Season - 05" as "2x05", which Sonarr understands.
 * @example withSeasonEpisode('Foo 2nd Season - 05') // 'Foo  - 2x05'
 */
export function withSeasonEpisode(title: string): string {
  const pattern = /\dnd Season - (\d){2}/
  const match = title.match(pattern)?.[0]
  if (!match) return title
  const episode = match.split(' - ').pop()
  const season = match.split('nd').shift()
  return title.replace(match, `${match} - ${season}x${episode}`).replace(pattern, '')
}

const SEASON_ALREADY_WRITTEN = /\bS\d{2}(?!\d)|\b\d{1,2}x\d{2,3}\b/i
const RELEASE_GROUPS = /^(?:\[[^\]]*\][\s_-]*)*/
const WORDS = /[\p{L}\p{N}]+/gu
const BETWEEN_WORDS = /^[^\p{L}\p{N}[\]]*/u
// Punctuation that closes the name, as in "Foo!" or "Foo (2023)".
const NAME_TAIL = '(?<tail>(?:[!?]+|\\))?)'
const SEPARATOR = '[\\s._:-]+'
// A dash between the name and a bare number means an episode, so only other punctuation ("Foo! 2") may come before it.
const BARE_SEPARATOR = '[^\\p{L}\\p{N}\\[\\]()–-]*[\\s._]'
const SEASON = '(?:(?:Season[\\s._]*|S)(?<season>\\d{1,2})(?!\\d)|(?<ordinal>\\d{1,2})(?:st|nd|rd|th)[\\s._]+Season\\b)'
const PART = 'Part[\\s._]*\\d{1,2}'
const YEAR = '(?<year>\\s*\\(\\d{4}\\))?'
// "Season 1-3", "Season 1 + 2", "S1-S3": one SNN would hide the other seasons. " - 05" is an episode.
const OTHER_SEASONS =
  '(?!\\s*[+&,~]\\s*(?:S|Season\\s*)?\\d|-S?\\d|\\s+-\\s*(?:S\\d|\\d(?!\\d))|\\s+(?:and|to)\\s+\\d|\\.\\d(?!\\d))'
const EPISODE_END = '(?:v\\d)?(?![\\p{L}\\p{N}]|\\.\\d)'
const RANGE = '(?<first>\\d{2,3})\\s*[~-]\\s*(?<last>\\d{2,3})'
const EPISODES = `\\s+-\\s*(?:\\(?${RANGE}(?:\\)|(?=${EPISODE_END}))|(?<episode>\\d{2,3})(?=${EPISODE_END})(?!\\s*[~-]\\s*\\d))`
const BATCH_TAGS = '(?=\\s*[\\[(].*\\b(?:batch|complete)\\b)'

// From the most to the least explicit way of writing the season; each is matched right after the series name.
const SEASON_FORMS = [
  `${YEAR}\\s*\\(${SEASON}(?:[\\s|,-]+(?<part>${PART}))?\\)`,
  `${YEAR}${SEPARATOR}${SEASON}${OTHER_SEASONS}(?:${EPISODES})?`,
  // Unpadded and below 10, and only with episodes or a batch tag after it; otherwise it may be an episode or a volume.
  `${BARE_SEPARATOR}(?<season>[2-9])(?:${EPISODES}|${BATCH_TAGS})`,
].map((form) => new RegExp(`^${NAME_TAIL}${form}`, 'iu'))

/**
 * Splits the title after the series name, whatever the punctuation; undefined when it does not start with the term.
 * Compares word by word, so that the term, which comes from the request, never becomes a pattern.
 * @example splitAfterName('[X] Foo - Bar 2', 'foo bar') // { head: '[X] Foo - Bar', rest: ' 2' }
 */
function splitAfterName(title: string, term: string): { head: string; rest: string } | undefined {
  const words = term.match(WORDS)
  if (!words) return undefined

  let rest = title.replace(RELEASE_GROUPS, '')
  for (const [index, word] of words.entries()) {
    if (index > 0) rest = rest.replace(BETWEEN_WORDS, '')
    if (rest.slice(0, word.length).toLowerCase() !== word.toLowerCase()) return undefined
    rest = rest.slice(word.length)
  }
  return { head: title.slice(0, title.length - rest.length), rest }
}

/** "E05", "E01-E27" or nothing. Without the E, Sonarr reads "S02 - 05" as part of the series name. */
function episodeTag({ episode, first, last }: Record<string, string | undefined>): string {
  if (episode) return `E${episode}`
  return first && last ? `E${first}-E${last}` : ''
}

/**
 * Título ajustado: title for Sonarr with the season as SNN, when the release starts with the term and only has the season
 * as a number or ordinal after it. Any other title only goes through withSeasonEpisode.
 * @example adjustedTitle('[X] Foo 2 - 01 ~ 12', 'Foo') // '[X] Foo S02E01-E12'
 */
export function adjustedTitle(title: string, term: string | undefined): string {
  const split = term && !SEASON_ALREADY_WRITTEN.test(title) ? splitAfterName(title, term) : undefined
  if (!split) return withSeasonEpisode(title)

  for (const form of SEASON_FORMS) {
    const match = form.exec(split.rest)
    if (!match?.groups) continue
    const { tail, season, ordinal, part, year } = match.groups
    const seasonTag = `S${(season ?? ordinal).padStart(2, '0')}${episodeTag(match.groups)}`
    const rest = split.rest.slice(match[0].length)
    return [split.head, tail, ` ${seasonTag}`, part ? ` ${part}` : '', year ?? '', rest].join('')
  }
  return withSeasonEpisode(title)
}
