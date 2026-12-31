import { PrismaService } from '../../infra/database/prisma.service'
import { AdmRepository } from './adm.repository'

describe('AdmRepository.insert', () => {
  it('grava o infohash normalizado do magnet importado', async () => {
    const create = jest.fn().mockResolvedValue(undefined)
    const repository = new AdmRepository({ torrent: { create } } as unknown as PrismaService)
    const row = { title: 'Frieren', magnet: `magnet:?xt=urn:btih:${'A'.repeat(40)}`, pubDate: new Date() }

    await repository.insert(row)
    expect(create).toHaveBeenCalledWith({ data: { ...row, infohash: 'a'.repeat(40) } })
  })
})
