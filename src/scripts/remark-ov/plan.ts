import {
  createLanguageClassifier,
  isUnsubtitledOriginal,
  LanguageMarker,
  LanguageRules,
} from '../../utils/language-marker'

export const STORED_MARKER: LanguageMarker = 'Legenda EN'

export interface StoredRelease {
  id: number
  title: string
  languageMarker: string | null
}

export interface Remark {
  id: number
  title: string
  before: LanguageMarker
  after: LanguageMarker | null
}

/**
 * The "OV" releases stored as Legenda EN that the classifier no longer marks so. The others stay as they are: their
 * marker may have come from the description, which is not stored.
 */
export function planRemark(rows: StoredRelease[], rules: LanguageRules): Remark[] {
  const { classify } = createLanguageClassifier(rules)
  return rows
    .filter(({ title, languageMarker }) => languageMarker === STORED_MARKER && isUnsubtitledOriginal(title))
    .map(({ id, title }) => ({ id, title, before: STORED_MARKER, after: classify(title) }))
}
