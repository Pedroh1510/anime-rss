import { Module } from '@nestjs/common'

import { ExtractorModule } from '../extractor/extractor.module'
import { TorznabController } from './torznab.controller'
import { TorznabRepository } from './torznab.repository'
import { TorznabService } from './torznab.service'

@Module({
  imports: [ExtractorModule],
  controllers: [TorznabController],
  providers: [TorznabService, TorznabRepository],
})
export class TorznabModule {}
