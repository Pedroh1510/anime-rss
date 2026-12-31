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
