import { Controller, Get, Param, Query, Res } from '@nestjs/common'
import { ApiParam, ApiTags } from '@nestjs/swagger'
import { Response } from 'express'

import { ExtractorService } from './extractor.service'

@ApiTags('Extractor')
@Controller('extractor')
export class ExtractorController {
  constructor(private readonly extractorService: ExtractorService) {}

  @Get('scan')
  async scan(@Res() res: Response) {
    await this.extractorService.scan()
    res.send('ok')
  }

  @Get('scan-all')
  async scanFull() {
    const total = await this.extractorService.scanFull()
    return { total }
  }

  @Get(':site')
  @ApiParam({ name: 'site', type: String })
  async scanBySite(@Param('site') site: string, @Query() query: Record<string, string>) {
    const total = await this.extractorService.scanBySite(site, query)
    return { total }
  }
}
