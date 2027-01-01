import { Test, TestingModule } from '@nestjs/testing'

import { PrismaService } from '../../infra/database/prisma.service'
import { matchesTerm } from '../../utils/term-filter'
import { TorznabRepository } from './torznab.repository'

const makePrismaMock = () => ({
  torrent: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
})

describe('TorznabRepository', () => {
  let repository: TorznabRepository
  let prisma: ReturnType<typeof makePrismaMock>

  beforeEach(async () => {
    prisma = makePrismaMock()

    const module: TestingModule = await Test.createTestingModule({
      providers: [TorznabRepository, { provide: PrismaService, useValue: prisma }],
    }).compile()

    repository = module.get(TorznabRepository)
  })

  describe('search', () => {
    it('sem termo, ordena por publicação: uma busca grava lançamentos antigos com id novo', async () => {
      await repository.search({ term: undefined, skip: 20, take: 10 })
      expect(prisma.torrent.findMany).toHaveBeenCalledWith({
        where: undefined,
        orderBy: [{ pubDate: 'desc' }, { id: 'desc' }],
        skip: 20,
        take: 10,
      })
    })

    it('filtra por title contains quando term informado', async () => {
      await repository.search({ term: 'naruto', skip: 0, take: 50 })
      expect(prisma.torrent.findMany).toHaveBeenCalledWith({
        where: matchesTerm('naruto'),
        orderBy: { id: 'desc' },
        skip: 0,
        take: 50,
      })
    })
  })

  it('devolve size como number', async () => {
    prisma.torrent.findMany.mockResolvedValue([{ id: 1, size: 8160437862n }])
    await expect(repository.search({ skip: 0, take: 50 })).resolves.toEqual([{ id: 1, size: 8160437862 }])
  })

  describe('count', () => {
    it('conta sem filtro quando term ausente', async () => {
      await repository.count({ term: undefined })
      expect(prisma.torrent.count).toHaveBeenCalledWith({ where: undefined })
    })

    it('conta com filtro quando term informado', async () => {
      await repository.count({ term: 'naruto' })
      expect(prisma.torrent.count).toHaveBeenCalledWith({
        where: matchesTerm('naruto'),
      })
    })

    it('soma os lançamentos achados pelo Nome no Nyaa', async () => {
      await repository.count({ term: 'naruto', releaseIds: [3, 4] })
      expect(prisma.torrent.count).toHaveBeenCalledWith({
        where: { OR: [matchesTerm('naruto'), { id: { in: [3, 4] } }] },
      })
    })
  })
})
