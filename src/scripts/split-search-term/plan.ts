import { parseLanguageMarker, strongestMarker } from '../../utils/language-marker'

export interface StoredRelease {
  id: number
  title: string
  magnet: string
  infohash: string | null
  pubDate: Date
  size: bigint | null
  languageMarker: string | null
  searchTerm: string | null
}

export interface SplitPlan {
  /** How many titles lose the term, the ones that end up merged included. */
  splitCount: number
  /** Rows to write, as they must end up. */
  changes: StoredRelease[]
  /** Rows without infohash whose data went to another row with the same title. */
  removedIds: number[]
  /** What comes before the group in the titles still like "X [Group] …", most common first. */
  leftovers: { prefix: string; count: number }[]
}

const YEAR_SUFFIX = / \(\d{4}\)$/
const EPISODE_SUFFIX = / \d{1,4}$/
const GROUP_IN_FRONT = /^\[([^\]]+)\]/
const BRACKETS = /\[[^\]]*\]|\([^)]*\)/g
const PREFIX_AND_GROUP = /^([^[]+) \[[^\]]+\] /
// "Foo [BD 1080p] …" is an original title: these are never the name of a group.
const QUALITY =
  /\d{3,4}p|\d{3,4}x\d{3,4}|[xh]\.?26[45]|\b(?:bd|bdrip|blu-?ray|web(?:-?dl|rip)?|hevc|av1|dual|multi|dub|pt-?br|batch|complete)\b/i
// "Foo - 05" and "Foo S01E05" are original titles even when the file inside is just "05.mkv".
const EPISODE_IN_FRONT = /^(?:[^\p{L}]|s\d|(?:season|episode|ep)\b)/iu
const WORDS_TO_COMPARE = 2

/**
 * Terms known, one per line, in lower case; a name with the year also counts without it, as Sonarr searches both ways.
 * @example parseTerms('Kanon (2006)') // Set { 'kanon (2006)', 'kanon' }
 */
export function parseTerms(text: string): Set<string> {
  const names = text
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean)
  return new Set(names.flatMap((name) => [name, name.replace(YEAR_SUFFIX, '')]))
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/** Name of the torrent, which does not have the term: it was only put in the title. */
function torrentNameOf(magnet: string): string {
  const name = /[?&]dn=([^&]*)/.exec(magnet)?.[1] ?? ''
  try {
    return decodeURIComponent(name.replace(/\+/g, ' '))
  } catch {
    return ''
  }
}

function startsWithWords(text: string, start: string[]): boolean {
  const words = wordsOf(text)
  return start.length > 0 && start.every((word, index) => words[index] === word)
}

/** True when `rest` is a whole release title, and not the end of one that starts with the name of the series. */
function isOriginalTitle(rest: string, prefix: string, torrentName: string): boolean {
  const group = GROUP_IN_FRONT.exec(rest)?.[1]
  if (group === undefined) {
    return !EPISODE_IN_FRONT.test(rest) && startsWithWords(torrentName, wordsOf(rest).slice(0, WORDS_TO_COMPARE))
  }
  const hasNameAfterGroup = /\p{L}/u.test(rest.replace(BRACKETS, ''))
  return hasNameAfterGroup && !QUALITY.test(group) && !startsWithWords(torrentName, wordsOf(`${prefix} ${group}`))
}

function isKnownTerm(prefix: string, rest: string, terms: Set<string>): boolean {
  const name = prefix.toLowerCase()
  // Sonarr also searches by absolute number: the term of "Frieren 05 [A] Sousou - 05" is "Frieren 05".
  return terms.has(name) || (rest.startsWith('[') && terms.has(name.replace(EPISODE_SUFFIX, '')))
}

/** Term and original title of a stored title; null when it has no known term in front. The longest term wins. */
function splitTitle({ title, magnet }: StoredRelease, terms: Set<string>): { term: string; title: string } | null {
  for (let end = title.lastIndexOf(' '); end > 0; end = title.lastIndexOf(' ', end - 1)) {
    const prefix = title.slice(0, end)
    const rest = title.slice(end + 1).trim()
    if (!isKnownTerm(prefix, rest, terms)) continue
    return isOriginalTitle(rest, prefix, torrentNameOf(magnet)) ? { term: prefix.trim(), title: rest } : null
  }
  return null
}

/** One row with the data of all: the lowest id, the largest size, the oldest date and the strongest marker. */
function mergeRows(rows: StoredRelease[]): StoredRelease {
  return [...rows]
    .sort((a, b) => a.id - b.id)
    .reduce((kept, row) => ({
      ...kept,
      size: kept.size === null || (row.size !== null && row.size > kept.size) ? row.size : kept.size,
      pubDate: row.pubDate < kept.pubDate ? row.pubDate : kept.pubDate,
      languageMarker: strongestMarker(kept.languageMarker, parseLanguageMarker(row.languageMarker)),
      searchTerm: kept.searchTerm ?? row.searchTerm,
    }))
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = groups.get(keyOf(item))
    if (group) group.push(item)
    else groups.set(keyOf(item), [item])
  }
  return groups
}

function countLeftovers(rows: StoredRelease[]): SplitPlan['leftovers'] {
  const prefixes = rows.map(({ title }) => PREFIX_AND_GROUP.exec(title)?.[1]).filter((prefix) => prefix !== undefined)
  return [...groupBy(prefixes, (prefix) => prefix)]
    .map(([prefix, { length }]) => ({ prefix, count: length }))
    .sort((a, b) => b.count - a.count)
}

/**
 * What to change so that no title has a known term in front of it. Reads only; planning again over the result
 * changes nothing.
 * @example planSplit(rows, parseTerms('Frieren')).changes // [{ title: '[A] Sousou - 01', searchTerm: 'Frieren', … }]
 */
export function planSplit(rows: StoredRelease[], terms: Set<string>): SplitPlan {
  const splits = rows.flatMap((row) => {
    const split = splitTitle(row, terms)
    return split ? [{ ...row, title: split.title, searchTerm: row.searchTerm ?? split.term }] : []
  })
  const splitById = new Map(splits.map((row) => [row.id, row]))
  const result = rows.map((row) => splitById.get(row.id) ?? row)

  // Rows without infohash are identified by title, so two of them cannot end up with the same one.
  const withoutInfohash = result.filter((row) => row.infohash === null)
  const collisions = [...groupBy(withoutInfohash, (row) => row.title).values()].filter((group) => group.length > 1)
  const merged = collisions.map(mergeRows)
  const collidedIds = new Set(collisions.flat().map((row) => row.id))
  const mergedIds = new Set(merged.map((row) => row.id))
  const removedIds = [...collidedIds].filter((id) => !mergedIds.has(id))

  return {
    splitCount: splits.length,
    changes: [...splits.filter((row) => !collidedIds.has(row.id)), ...merged],
    removedIds,
    leftovers: countLeftovers(result),
  }
}
