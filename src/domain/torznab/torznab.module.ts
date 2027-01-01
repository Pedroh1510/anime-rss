import { Module } from '@nestjs/common'

import { ExtractorModule } from '../extractor/extractor.module'
import { NyaaNameModule } from '../nyaa-name/nyaa-name.module'
import { TorznabController } from './torznab.controller'
import { TorznabRepository } from './torznab.repository'
import { TorznabService } from './torznab.service'

@Module({
  imports: [ExtractorModule, NyaaNameModule],
  controllers: [TorznabController],
  providers: [TorznabService, TorznabRepository],
})
export class TorznabModule {}
