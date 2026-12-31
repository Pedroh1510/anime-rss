import { ConflictException } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { Prisma } from '@prisma/client'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PrismaService } from '../../infra/database/prisma.service'
import { matchesTerm } from '../../utils/term-filter'
import { RssRepository } from './rss.repository'

const makePrismaMock = () => ({
  torrent: {
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn(),
  },
})

describe('RssRepository', () => {
  let repository: RssRepository
  let prisma: ReturnType<typeof makePrismaMock>

  beforeEach(async () => {
    prisma = makePrismaMock()

    const module: TestingModule = await Test.createTestingModule({
      providers: [RssRepository, { provide: PrismaService, useValue: prisma }],
    }).compile()

    repository = module.get(RssRepository)
  })

  describe('list', () => {
    it('ordena por id desc (ordem de inserção, não pubDate da fonte)', async () => {
      await repository.list({ term: undefined, limit: 100 })
      expect(prisma.torrent.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { id: 'desc' } }))
    })

    it('não aplica limit quando term é informado', async () => {
      await repository.list({ term: 'naruto', limit: undefined })
      expect(prisma.torrent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: undefined,
          where: matchesTerm('naruto'),
          orderBy: { id: 'desc' },
        })
      )
    })
  })

  describe('listAll', () => {
    it('ordena por id desc com limit 100', async () => {
      await repository.listAll()
      expect(prisma.torrent.findMany).toHaveBeenCalledWith({ take: 100, orderBy: { id: 'desc' } })
    })
  })

  // Prisma returns BIGINT as BigInt, which JSON.stringify rejects in /rss/json, /rss/all and POST /rss.
  describe('size', () => {
    it.each([
      [8160437862n, 8160437862],
      [null, null],
    ])('devolve size %p como %p, serializável em JSON', async (stored, size) => {
      prisma.torrent.findMany.mockResolvedValue([{ id: 1, size: stored }])
      prisma.torrent.create.mockResolvedValue({ id: 1, size: stored })
      const created = await repository.create({ title: 'a', magnet: 'b', pubDate: new Date() })

      expect(await repository.list({})).toEqual([{ id: 1, size }])
      expect(await repository.listAll()).toEqual([{ id: 1, size }])
      expect(JSON.parse(JSON.stringify(created))).toEqual({ id: 1, size })
    })
  })

  describe('create', () => {
    const data = { title: 'Frieren - 01', magnet: 'magnet:?xt=urn:btih:abc', pubDate: new Date('2026-10-05T12:00:00Z') }

    it('create insere o torrent', async () => {
      prisma.torrent.create.mockResolvedValue({ id: 1, ...data, size: null })

      await expect(repository.create(data)).resolves.toEqual({ id: 1, ...data, size: null })
      expect(prisma.torrent.create).toHaveBeenCalledWith({
        data: { ...data, infohash: null, languageMarker: 'Legenda PT-BR' },
      })
    })

    it('create grava o infohash normalizado do magnet', async () => {
      prisma.torrent.create.mockResolvedValue({ id: 1, ...data, size: null })
      const magnet = `magnet:?xt=urn:btih:${'A'.repeat(40)}`

      await repository.create({ ...data, magnet })
      expect(prisma.torrent.create).toHaveBeenCalledWith({
        data: { ...data, magnet, infohash: 'a'.repeat(40), languageMarker: 'Legenda PT-BR' },
      })
    })

    it('create converte P2002 em ConflictException', async () => {
      prisma.torrent.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: '6' })
      )

      const error = await repository.create(data).catch((e) => e)
      expect(error).toBeInstanceOf(ConflictException)
      expect(error.message).toEqual('Torrent Frieren - 01 already exists')
    })

    it('create relança erros que não são P2002', async () => {
      const original = new Error('db down')
      prisma.torrent.create.mockRejectedValue(original)

      await expect(repository.create(data)).rejects.toBe(original)
    })

    it('schema identifica o Torrent pelo infohash, não pelo título', () => {
      const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf-8')
      const torrentModel = schema.match(/model Torrent \{[^}]*\}/)?.[0] ?? ''
      expect(torrentModel).toMatch(/infohash\s+String\?\s+@unique/)
      expect(torrentModel).not.toMatch(/title\s+String\s+@unique/)
    })
  })
})
