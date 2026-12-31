const BYTES_PER_UNIT = { B: 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 } as const

// "7.6 GiB", "363.84MB", "900 Bytes"; thousands separators allowed ("1,024.5 MiB").
const SIZE_PATTERN = /^(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:([KMGT])i?B|B|Bytes?)$/i

/**
 * Converts the size text a Fonte reports into bytes; null when it is missing, unreadable or zero.
 * "MB" counts as binary like "MiB": Erai writes "364.23MB" for the release Nyaa lists as "364.2 MiB".
 * @example parseReleaseSize('7.6 GiB') // 8160437862
 */
export function parseReleaseSize(text: unknown): number | null {
  if (typeof text !== 'string') return null
  const match = SIZE_PATTERN.exec(text.trim())
  if (!match) return null
  const unit = (match[2] ?? 'B').toUpperCase() as keyof typeof BYTES_PER_UNIT
  const bytes = Math.round(Number(match[1].replaceAll(',', '')) * BYTES_PER_UNIT[unit])
  return bytes > 0 && Number.isSafeInteger(bytes) ? bytes : null
}

/**
 * Writes bytes the way Nyaa does. Stops at GiB because Sonarr's size parser does not know TiB.
 * @example formatReleaseSize(8160437862) // '7.6 GiB'
 */
export function formatReleaseSize(bytes: number): string {
  if (bytes < BYTES_PER_UNIT.K) return `${bytes} Bytes`
  if (bytes < BYTES_PER_UNIT.M) return `${(bytes / BYTES_PER_UNIT.K).toFixed(1)} KiB`
  if (bytes < BYTES_PER_UNIT.G) return `${(bytes / BYTES_PER_UNIT.M).toFixed(1)} MiB`
  return `${(bytes / BYTES_PER_UNIT.G).toFixed(1)} GiB`
}

/**
 * Turns the BIGINT Prisma returns into a number, because JSON.stringify throws on BigInt.
 * @example withNumericSize({ id: 1, size: 900n }) // { id: 1, size: 900 }
 */
export function withNumericSize<T extends { size: bigint | null }>(row: T): Omit<T, 'size'> & { size: number | null } {
  return { ...row, size: row.size == null ? null : Number(row.size) }
}
