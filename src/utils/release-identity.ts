const INFOHASH_PATTERN = /urn:btih:([0-9a-f]{40}|[a-z2-7]{32})(?![0-9a-z])/i
const TRACKER_PARAM = /^tr(\.\d+)?=/i
const BASE32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'
const BASE32_LENGTH = 32

interface IncomingRelease {
  title: string
  link: string
  term?: string
  size?: number | null
}

interface StoredRelease {
  title: string
  magnet: string
  size: bigint | null
}

function base32ToHex(text: string): string {
  const bits = [...text].map((char) => BASE32_ALPHABET.indexOf(char).toString(2).padStart(5, '0')).join('')
  return (bits.match(/.{4}/g) ?? []).map((nibble) => parseInt(nibble, 2).toString(16)).join('')
}

/**
 * Identity of a Lançamento: the magnet's infohash as 40 lowercase hex chars, null when it has none.
 * @example infohashOf('magnet:?xt=urn:btih:C12F...') // 'c12f...'
 */
export function infohashOf(magnet: string): string | null {
  const hash = INFOHASH_PATTERN.exec(magnet)?.[1].toLowerCase()
  if (!hash) return null
  return hash.length === BASE32_LENGTH ? base32ToHex(hash) : hash
}

function trackerKey(param: string): string {
  const value = param.slice(param.indexOf('=') + 1)
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Returns `base` with the trackers of both magnets, each one once; everything else (`dn` included) comes from `base`.
 * @example mergeTrackers('magnet:?dn=A&tr=x', 'magnet:?dn=B&tr=y') // 'magnet:?dn=A&tr=x&tr=y'
 */
export function mergeTrackers(base: string, other: string): string {
  const baseParams = base.split('&')
  const trackers = [...baseParams, ...other.split('&')].filter((param) => TRACKER_PARAM.test(param))
  const seen = new Set<string>()
  const uniqueTrackers = trackers.filter((param) => {
    const key = trackerKey(param)
    return !seen.has(key) && seen.add(key)
  })
  return [...baseParams.filter((param) => !TRACKER_PARAM.test(param)), ...uniqueTrackers].join('&')
}

/**
 * Title as stored: the term, when there is one, goes in front so Sonarr finds the release by the name it searched.
 * @example releaseTitle({ title: '[A] Sousou - 01', term: 'Frieren' }) // 'Frieren [A] Sousou - 01'
 */
export function releaseTitle({ title, term }: Pick<IncomingRelease, 'title' | 'term'>): string {
  return `${term ?? ''} ${title.trim()}`.trim()
}

function largestSize(known: bigint | null, incoming: number | null | undefined): bigint | null {
  if (incoming == null) return known
  const size = BigInt(incoming)
  return known !== null && known > size ? known : size
}

/**
 * Combines a stored Lançamento with a new sighting of the same infohash. A title with a term replaces an original
 * one and is never replaced; the magnet keeps the `dn` that came with the chosen title.
 */
export function mergeRelease(stored: StoredRelease, incoming: IncomingRelease): StoredRelease {
  const hasStoredTerm = stored.title.endsWith(` ${incoming.title.trim()}`)
  const isTitleReplaced = Boolean(incoming.term?.trim()) && !hasStoredTerm
  return {
    title: isTitleReplaced ? releaseTitle(incoming) : stored.title,
    magnet: isTitleReplaced ? mergeTrackers(incoming.link, stored.magnet) : mergeTrackers(stored.magnet, incoming.link),
    size: largestSize(stored.size, incoming.size),
  }
}
