import { decodeEntryTitle } from './title-entities'

const decode = (title: string) => decodeEntryTitle({ title }).title

describe('decodeEntryTitle', () => {
  it.each([
    ['decimal', 'I&#39;ll &#34;Cash&#34; In', 'I\'ll "Cash" In'],
    ['hex', 'I&#x27;ll &#X22;Cash&#x22; In', 'I\'ll "Cash" In'],
    ['com nome do XML', '&quot;A&quot; &apos;B&apos; &lt;C&gt; D &amp; E', '"A" \'B\' <C> D & E'],
    ['com nome do HTML', 'Pok&eacute;mon &ndash; 01&hellip;', 'Pokémon – 01…'],
    ['fora do BMP', '&#128512;', '😀'],
  ])('converte entidade %s', (_, title, expected) => {
    expect(decode(title)).toBe(expected)
  })

  it.each([['Tom & Jerry'], ['R&D; Q&A'], ['A &copy B &#39 C'], ['&naoexiste; &;'], ['Sem entidade [1080p]']])(
    'não muda %j',
    (title) => {
      expect(decode(title)).toBe(title)
    }
  )

  it('converte uma vez só', () => {
    expect(decode('&amp;#39; &amp;amp; &#38;lt;')).toBe('&#39; &amp; &lt;')
  })

  it('preserva os outros campos e não altera a entrada', () => {
    const entry = { title: 'A &amp; B', link: 'https://x/?a=1&amp;b=2' }
    expect(decodeEntryTitle(entry)).toEqual({ title: 'A & B', link: 'https://x/?a=1&amp;b=2' })
    expect(entry.title).toBe('A &amp; B')
  })

  // The XML parser turns <title>86</title> into a number and omits a missing title.
  it.each([[86], [undefined]])('devolve a entrada como veio quando o título é %p', (title) => {
    const entry = { title }
    expect(decodeEntryTitle(entry)).toBe(entry)
  })
})
