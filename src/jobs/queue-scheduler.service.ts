import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, OnModuleInit, Logger } from '@nestjs/common'
import { JobSchedulerTemplateOptions, Queue } from 'bullmq'

const CRON_SCHEDULER_ID = 'cron'

@Injectable()
export class QueueSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(QueueSchedulerService.name)

  constructor(
    @InjectQueue('Anime process') private readonly animeQueue: Queue,
    @InjectQueue('Adm Anime') private readonly admAnimeQueue: Queue
  ) {}

  async onModuleInit() {
    this.logger.log('Setting up recurring jobs')
    await this.scheduleCron(this.animeQueue, '30 * * * *', { removeOnComplete: true, removeOnFail: { age: 1800 } })
    await this.scheduleCron(this.admAnimeQueue, '1 * * * *', { removeOnComplete: true, removeOnFail: { age: 60 } })
  }

  private async scheduleCron(queue: Queue, pattern: string, opts: JobSchedulerTemplateOptions): Promise<void> {
    await queue.upsertJobScheduler(CRON_SCHEDULER_ID, { pattern }, { name: 'cron', opts })
    await this.removeOtherSchedulers(queue)
  }

  // Crons created by bullmq 5 (`repeat` option) stay in Redis under a hash key and bullmq 6
  // keeps running them, so without this every cron job would run twice.
  private async removeOtherSchedulers(queue: Queue): Promise<void> {
    const schedulers = await queue.getJobSchedulers()
    for (const { key } of schedulers) {
      if (key === CRON_SCHEDULER_ID) continue
      await queue.removeJobScheduler(key)
      this.logger.log(`Removed old scheduler ${key} from ${queue.name}`)
    }
  }
}
