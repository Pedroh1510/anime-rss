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
  searchTerm: string | null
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

/** Termo de busca to store; null when the release came without one. */
export function searchTermOf({ term }: Pick<IncomingRelease, 'term'>): string | null {
  return term?.trim() || null
}

function largestSize(known: bigint | null, incoming: number | null | undefined): bigint | null {
  if (incoming == null) return known
  const size = BigInt(incoming)
  return known !== null && known > size ? known : size
}

/**
 * Combines a stored Lançamento with a new sighting of the same infohash. The stored title, term and `dn` stay; the
 * new term only fills an empty one. Older versions stored the term in front of the title: it goes to its place.
 */
export function mergeRelease(stored: StoredRelease, incoming: IncomingRelease): StoredRelease {
  const originalTitle = incoming.title.trim()
  const hasTermInTitle = stored.title.endsWith(` ${originalTitle}`)
  const termInTitle = hasTermInTitle ? stored.title.slice(0, -originalTitle.length).trim() : null
  return {
    title: hasTermInTitle ? originalTitle : stored.title,
    searchTerm: stored.searchTerm ?? termInTitle ?? searchTermOf(incoming),
    magnet: mergeTrackers(stored.magnet, incoming.link),
    size: largestSize(stored.size, incoming.size),
  }
}
