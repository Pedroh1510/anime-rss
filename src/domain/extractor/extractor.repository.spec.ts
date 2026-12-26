import { PrismaService } from '../../infra/database/prisma.service'
import { ExtractorRepository } from './extractor.repository'

interface TorrentUpsert {
  where: { title: string }
  create: Record<string, unknown>
  update: Record<string, unknown>
}

class FakePrisma {
  readonly upserts: TorrentUpsert[] = []
  readonly torrent = {
    upsert: async (args: TorrentUpsert) => {
      this.upserts.push(args)
    },
  }
}

const ITEM = { title: 'Frieren - 01', link: 'magnet:?xt=1', date: new Date('2026-12-26T00:00:00Z') }

async function saveWith(size?: number | null): Promise<TorrentUpsert> {
  const prisma = new FakePrisma()
  await new ExtractorRepository(prisma as unknown as PrismaService).save({ ...ITEM, size })
  return prisma.upserts[0]
}

describe('ExtractorRepository.save', () => {
  it('stores a known size on create and on update', async () => {
    const upsert = await saveWith(900)
    expect(upsert.create).toEqual({ magnet: ITEM.link, title: ITEM.title, pubDate: ITEM.date, size: 900 })
    expect(upsert.update).toEqual({ size: 900 })
  })

  it.each([[null], [undefined]])('never overwrites a known size with %p', async (size) => {
    const upsert = await saveWith(size)
    expect(upsert.create.size).toBeNull()
    expect(upsert.update).toEqual({})
  })
})
