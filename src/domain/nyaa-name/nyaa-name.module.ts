import { Module } from '@nestjs/common'

import { NyaaNameController } from './nyaa-name.controller'
import { NyaaNameRepository } from './nyaa-name.repository'
import { NyaaNameService } from './nyaa-name.service'

@Module({
  controllers: [NyaaNameController],
  providers: [NyaaNameService, NyaaNameRepository],
  exports: [NyaaNameService],
})
export class NyaaNameModule {}
