import { ConflictException, NotFoundException } from '@nestjs/common'

import { NyaaNameRepository } from './nyaa-name.repository'
import { NyaaNameService } from './nyaa-name.service'

const FU = { id: 1, name: 'Fu', tvdbId: 10, seriesTitle: 'Foo' }

const makeService = (overrides: Partial<Record<keyof NyaaNameRepository, jest.Mock>> = {}) => {
  const repository = {
    list: jest.fn().mockResolvedValue([FU]),
    create: jest.fn().mockResolvedValue(FU),
    findByKey: jest.fn().mockResolvedValue(FU),
    delete: jest.fn().mockResolvedValue(true),
    findCandidates: jest.fn().mockResolvedValue([]),
    ...overrides,
  }
  return { repository, service: new NyaaNameService(repository as unknown as NyaaNameRepository) }
}

describe('NyaaNameService', () => {
  it('guarda o nome como digitado, com a chave de comparação', async () => {
    const { service, repository } = makeService()
    await expect(service.create({ name: 'Ação: Total', tvdbId: 10, seriesTitle: 'Foo' })).resolves.toBe(FU)
    expect(repository.create).toHaveBeenCalledWith({
      name: 'Ação: Total',
      nameKey: 'acao total',
      tvdbId: 10,
      seriesTitle: 'Foo',
    })
  })

  it('no nome repetido, diz de qual série ele é', async () => {
    const { service } = makeService({ create: jest.fn().mockResolvedValue(null) })
    const creation = service.create({ name: 'FU', tvdbId: 20, seriesTitle: 'Bar' })
    await expect(creation).rejects.toThrow(new ConflictException('Name "FU" already exists for Foo (tvdbId 10)'))
  })

  it('ainda responde conflito se o nome repetido foi apagado nesse meio-tempo', async () => {
    const missing = jest.fn().mockResolvedValue(null)
    const { service } = makeService({ create: missing, findByKey: missing })
    const creation = service.create({ name: 'FU', tvdbId: 20, seriesTitle: 'Bar' })
    await expect(creation).rejects.toThrow(new ConflictException('Name "FU" already exists'))
  })

  it('apagar o que não existe é NotFound', async () => {
    const { service } = makeService({ delete: jest.fn().mockResolvedValue(false) })
    await expect(service.delete(5)).rejects.toThrow(NotFoundException)
  })

  it('a prévia descarta os candidatos sem o nome inteiro', async () => {
    const candidates = [
      { id: 2, title: '[X] Fu - 02' },
      { id: 1, title: '[X] Fubar - 01' },
    ]
    const { service } = makeService({ findCandidates: jest.fn().mockResolvedValue(candidates) })
    await expect(service.preview('fu')).resolves.toEqual({ total: 1, examples: ['[X] Fu - 02'] })
  })

  it('limita os ids ao que cabe numa consulta do Postgres', async () => {
    const candidates = Array.from({ length: 30_001 }, (_, id) => ({ id, title: 'Fu' }))
    const { service } = makeService({ findCandidates: jest.fn().mockResolvedValue(candidates) })
    await expect(service.releaseIds(['Fu', 'Ba'])).resolves.toHaveLength(30_000)
  })
})
