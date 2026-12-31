import { planRemark } from './plan'

const RULES = { acceptedTags: ['pt-br', 'lusa'], englishGroups: ['ToonsHub'] }
const markerAfter = (title: string, languageMarker: string | null) =>
  planRemark([{ id: 7, title, languageMarker }], RULES).map(({ after }) => after)

it.each([
  ['[ToonsHub] Foo - 01 OV', null],
  ['[X] Foo - 01 OV (English-Sub)', null],
  // Stored before the tag was accepted
  ['[ToonsHub] Foo - 01 OV Lusa', 'Legenda PT-BR'],
])('remarca %s, gravado como Legenda EN → %s', (title, after) => {
  expect(planRemark([{ id: 7, title, languageMarker: 'Legenda EN' }], RULES)).toEqual([
    { id: 7, title, before: 'Legenda EN', after },
  ])
})

it.each([
  ['[ToonsHub] Foo - 01 OV (MSubs)', 'Legenda EN'],
  ['[ToonsHub] Foo OVA - 01', 'Legenda EN'],
  // Without "OV" the marker may have come from the description, which is not stored
  ['[X] Foo - 01', 'Legenda EN'],
  ['[ToonsHub] Foo - 01 OV', 'Legenda PT-BR'],
  ['[ToonsHub] Foo - 01 OV', 'Dublado PT-BR'],
  ['[ToonsHub] Foo - 01 OV', null],
])('não mexe em %s gravado como %s', (title, stored) => {
  expect(markerAfter(title, stored)).toEqual([])
})
