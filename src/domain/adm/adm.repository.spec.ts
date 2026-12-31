import { PrismaService } from '../../infra/database/prisma.service'
import { AdmRepository } from './adm.repository'

describe('AdmRepository.insert', () => {
  it('grava o infohash normalizado do magnet importado', async () => {
    const create = jest.fn().mockResolvedValue(undefined)
    const repository = new AdmRepository({ torrent: { create } } as unknown as PrismaService)
    const row = { title: 'Frieren', magnet: `magnet:?xt=urn:btih:${'A'.repeat(40)}`, pubDate: new Date() }

    await repository.insert(row)
    expect(create).toHaveBeenCalledWith({
      data: { ...row, infohash: 'a'.repeat(40), languageMarker: 'Legenda PT-BR', searchTerm: null },
    })
  })

  // An export made before the marker has no column; a row without a marker has an empty cell.
  it.each([
    ['Frieren', undefined, 'Legenda PT-BR'],
    ['Frieren Dublado', '', 'Dublado PT-BR'],
    ['Frieren', 'qualquer', 'Legenda PT-BR'],
    ['Frieren', 'Legenda EN', 'Legenda EN'],
  ])('importa %s com marcador %p como %s', async (title, languageMarker, expected) => {
    const create = jest.fn().mockResolvedValue(undefined)
    const repository = new AdmRepository({ torrent: { create } } as unknown as PrismaService)

    await repository.insert({ title, magnet: 'magnet:?dn=a', pubDate: new Date(), languageMarker })
    expect(create.mock.calls[0][0].data.languageMarker).toBe(expected)
  })

  // An empty CSV cell comes as ''.
  it.each([
    [undefined, null],
    ['', null],
    ['Frieren', 'Frieren'],
  ])('importa o termo de busca %p como %p', async (searchTerm, expected) => {
    const create = jest.fn().mockResolvedValue(undefined)
    const repository = new AdmRepository({ torrent: { create } } as unknown as PrismaService)

    await repository.insert({ title: '[A] Sousou', magnet: 'magnet:?dn=a', pubDate: new Date(), searchTerm })
    expect(create.mock.calls[0][0].data.searchTerm).toBe(expected)
  })
})
