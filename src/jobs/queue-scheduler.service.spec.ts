import { getQueueToken } from '@nestjs/bullmq'
import { Test } from '@nestjs/testing'

import { QueueSchedulerService } from './queue-scheduler.service'

const LEGACY_KEY = 'legacy-repeat'

class FakeQueue {
  readonly schedulers: Map<string, unknown>

  constructor(existingKeys: string[] = []) {
    this.schedulers = new Map(existingKeys.map((key) => [key, {}]))
  }

  async upsertJobScheduler(id: string, repeat: unknown, template: unknown) {
    this.schedulers.set(id, { repeat, template })
  }

  async getJobSchedulers() {
    return [...this.schedulers.keys()].map((key) => ({ key }))
  }

  async removeJobScheduler(id: string) {
    return this.schedulers.delete(id)
  }
}

async function startScheduler(existingKeys: string[] = []) {
  const animeQueue = new FakeQueue(existingKeys)
  const admAnimeQueue = new FakeQueue(existingKeys)
  const module = await Test.createTestingModule({
    providers: [
      QueueSchedulerService,
      { provide: getQueueToken('Anime process'), useValue: animeQueue },
      { provide: getQueueToken('Adm Anime'), useValue: admAnimeQueue },
    ],
  }).compile()
  await module.get(QueueSchedulerService).onModuleInit()
  return { animeQueue, admAnimeQueue }
}

describe('QueueSchedulerService', () => {
  it('agenda um cron por fila', async () => {
    const { animeQueue, admAnimeQueue } = await startScheduler()

    expect([...animeQueue.schedulers]).toEqual([
      [
        'cron',
        {
          repeat: { pattern: '30 * * * *' },
          template: { name: 'cron', opts: { removeOnComplete: true, removeOnFail: { age: 1800 } } },
        },
      ],
    ])
    expect([...admAnimeQueue.schedulers]).toEqual([
      [
        'cron',
        {
          repeat: { pattern: '1 * * * *' },
          template: { name: 'cron', opts: { removeOnComplete: true, removeOnFail: { age: 60 } } },
        },
      ],
    ])
  })

  it('remove o cron legado do bullmq 5 para o job não rodar em dobro', async () => {
    const { animeQueue, admAnimeQueue } = await startScheduler([LEGACY_KEY])

    expect([...animeQueue.schedulers.keys()]).toEqual(['cron'])
    expect([...admAnimeQueue.schedulers.keys()]).toEqual(['cron'])
  })
})
