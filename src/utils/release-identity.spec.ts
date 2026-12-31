import { infohashOf, mergeRelease, mergeTrackers, releaseTitle } from './release-identity'

const HEX = 'c12fe1c06bba254a9dc9f519b335aa7c1367a88a'
const BASE32 = 'YEX6DQDLXISUVHOJ6UM3GNNKPQJWPKEK'
const magnetOf = (hash: string, rest = '') => `magnet:?xt=urn:btih:${hash}${rest}`

describe('infohashOf', () => {
  it.each([
    ['hex minúsculo', magnetOf(HEX, '&dn=a')],
    ['hex maiúsculo', magnetOf(HEX.toUpperCase())],
    ['base32', magnetOf(BASE32, '&dn=a')],
    ['base32 minúsculo', magnetOf(BASE32.toLowerCase())],
    ['btih fora da primeira posição', `magnet:?dn=a&xt=urn:btih:${HEX}`],
  ])('normaliza %s para hex minúsculo de 40', (_, magnet) => {
    expect(infohashOf(magnet)).toBe(HEX)
  })

  it.each([
    ['sem btih', 'magnet:?dn=a'],
    ['btih curto', magnetOf('abc')],
    ['btih longo demais', magnetOf(`${HEX}ff`)],
    ['link http', 'https://nyaa.si/download/1.torrent'],
    ['vazio', ''],
  ])('devolve null para %s', (_, magnet) => {
    expect(infohashOf(magnet)).toBeNull()
  })
})

describe('mergeTrackers', () => {
  it('junta os trackers dos dois magnets sem repetir e mantém o dn do primeiro', () => {
    const base = magnetOf(HEX, '&dn=A&tr=udp%3A%2F%2Fa%3A80&tr=udp%3A%2F%2Fb%3A80')
    const other = magnetOf(HEX, '&dn=B&tr=udp%3A%2F%2Fb%3A80&tr=udp%3A%2F%2Fc%3A80')
    expect(mergeTrackers(base, other)).toBe(
      magnetOf(HEX, '&dn=A&tr=udp%3A%2F%2Fa%3A80&tr=udp%3A%2F%2Fb%3A80&tr=udp%3A%2F%2Fc%3A80')
    )
  })

  it('reconhece o mesmo tracker com e sem percent-encoding', () => {
    const base = magnetOf(HEX, '&tr=udp%3a%2f%2fa%3a80')
    expect(mergeTrackers(base, magnetOf(HEX, '&tr=udp://a:80'))).toBe(base)
  })

  it('não quebra com percent-encoding inválido', () => {
    expect(mergeTrackers(magnetOf(HEX), magnetOf(HEX, '&tr=%zz'))).toBe(magnetOf(HEX, '&tr=%zz'))
  })
})

describe('releaseTitle', () => {
  it('põe o termo na frente quando existe', () => {
    expect(releaseTitle({ title: '[A] Sousou - 01', term: 'Frieren' })).toBe('Frieren [A] Sousou - 01')
  })

  it.each([[undefined], [''], ['  ']])('não deixa espaço nas pontas com termo %p', (term) => {
    expect(releaseTitle({ title: ' [A] Sousou - 01 ', term })).toBe('[A] Sousou - 01')
  })
})

describe('mergeRelease', () => {
  const stored = { title: '[A] Sousou - 01', magnet: magnetOf(HEX, '&dn=old&tr=a'), size: 100n }
  const incoming = { title: '[A] Sousou - 01', link: magnetOf(HEX, '&dn=new&tr=b'), date: new Date() }

  it('a Busca por termo troca um título original e o magnet passa a ter o dn dela', () => {
    expect(mergeRelease(stored, { ...incoming, term: 'Frieren' })).toMatchObject({
      title: 'Frieren [A] Sousou - 01',
      magnet: magnetOf(HEX, '&dn=new&tr=b&tr=a'),
    })
  })

  it('a Varredura não troca um título que já tem termo', () => {
    const withTerm = { ...stored, title: 'Frieren [A] Sousou - 01' }
    expect(mergeRelease(withTerm, incoming)).toMatchObject({
      title: 'Frieren [A] Sousou - 01',
      magnet: magnetOf(HEX, '&dn=old&tr=a&tr=b'),
    })
  })

  it('outro termo não troca um título que já tem termo', () => {
    const withTerm = { ...stored, title: 'Frieren [A] Sousou - 01' }
    expect(mergeRelease(withTerm, { ...incoming, term: 'Outro nome' }).title).toBe('Frieren [A] Sousou - 01')
  })

  it('sem termo dos dois lados, mantém o título guardado', () => {
    expect(mergeRelease(stored, { ...incoming, title: '[Erai] Sousou 01' }).title).toBe(stored.title)
  })

  it.each([
    [100n, 200, 200n],
    [200n, 100, 200n],
    [100n, null, 100n],
    [100n, undefined, 100n],
    [null, 100, 100n],
    [null, null, null],
  ])('tamanho guardado %p e recebido %p resulta em %p', (known, size, expected) => {
    expect(mergeRelease({ ...stored, size: known }, { ...incoming, size }).size).toBe(expected)
  })
})
