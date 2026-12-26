import { formatReleaseSize, parseReleaseSize } from './release-size'

describe('parseReleaseSize', () => {
  it.each([
    ['7.6 GiB', 8160437862],
    ['249.0 MiB', 261095424],
    ['1.2 TiB', 1319413953331],
    ['512 KiB', 524288],
    ['900 B', 900],
    ['900 Bytes', 900],
    // Erai labels binary sizes as MB/GB and writes no space.
    ['363.84MB', 381513892],
    ['8.41GB', 9030168740],
    ['  7.6   gib ', 8160437862],
    ['1,024.5 MiB', 1074266112],
  ])('converts %j to %d bytes', (text, bytes) => {
    expect(parseReleaseSize(text)).toBe(bytes)
  })

  it.each([
    [''],
    ['abc'],
    ['7.6'],
    ['7.6 XiB'],
    ['GiB'],
    ['-1 GiB'],
    ['1.2.3 GiB'],
    ['0 B'],
    ['0.0 MiB'],
    ['99999999 TiB'],
  ])('returns null for %j', (text) => {
    expect(parseReleaseSize(text)).toBeNull()
  })

  it.each([[undefined], [null], [900], [{}]])('returns null for non-text %p', (value) => {
    expect(parseReleaseSize(value)).toBeNull()
  })
})

describe('formatReleaseSize', () => {
  it.each([
    [8160437862, '7.6 GiB'],
    [261095424, '249.0 MiB'],
    [524288, '512.0 KiB'],
    [900, '900 Bytes'],
    // Sonarr's size regex only knows K/M/G: "1.2 TiB" would read as unknown.
    [1319413953331, '1228.8 GiB'],
  ])('formats %d bytes as %j', (bytes, text) => {
    expect(formatReleaseSize(bytes)).toBe(text)
  })
})
