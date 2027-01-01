import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'

import { CreateNyaaNameDto, ListNyaaNamesDto, NyaaNameIdDto, PreviewNyaaNameDto } from './dto/nyaa-name.dto'
import { NyaaNameService } from './nyaa-name.service'

@ApiTags('ADM')
@Controller('adm/nyaa-names')
export class NyaaNameController {
  constructor(private readonly nyaaNameService: NyaaNameService) {}

  @Get()
  async list(@Query() { tvdbId }: ListNyaaNamesDto) {
    return this.nyaaNameService.list(tvdbId)
  }

  @Get('preview')
  async preview(@Query() { name }: PreviewNyaaNameDto) {
    return this.nyaaNameService.preview(name)
  }

  @Post()
  async create(@Body() body: CreateNyaaNameDto) {
    return this.nyaaNameService.create(body)
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Param() { id }: NyaaNameIdDto) {
    await this.nyaaNameService.delete(id)
  }
}
