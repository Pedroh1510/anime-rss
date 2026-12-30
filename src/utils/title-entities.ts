import { decodeHTMLStrict } from 'entities'

/**
 * Turns the HTML entities of a feed entry's title into characters. Call it once, after the XML parser: the parser
 * leaves numeric entities (`&#39;`) as text. Strict, so an `&` that does not start a complete entity stays.
 * @example decodeEntryTitle({ title: 'I&#39;ll' }) // { title: "I'll" }
 */
export function decodeEntryTitle<T extends { title?: unknown }>(entry: T): T {
  // The parser yields a number for <title>86</title> and nothing for a missing one.
  if (typeof entry.title !== 'string') return entry
  return { ...entry, title: decodeHTMLStrict(entry.title) }
}
