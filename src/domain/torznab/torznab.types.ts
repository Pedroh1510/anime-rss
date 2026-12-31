export interface TorznabQuery {
  t?: string
  q?: string
  season?: string
  ep?: string
  cat?: string
  offset?: string
  limit?: string
}

export interface TorznabAnswer {
  xml: string
  /** How many items this page has; null for caps. */
  items: number | null
  /** How many items the term has in all pages; null for caps. */
  total: number | null
}

export interface TorrentRecord {
  id: number
  title: string
  magnet: string
  pubDate: Date
  size: number | null
  languageMarker: string | null
}
