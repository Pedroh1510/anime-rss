import { applyDecorators } from '@nestjs/common'
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator'

const NAME_MAX_LENGTH = 500
const INT_COLUMN_MAX = 2 ** 31 - 1
// At least one letter or number, or there is nothing to compare; control characters do not fit in the database.
const COMPARABLE_TEXT = /^\P{Cc}*[\p{L}\p{N}]\P{Cc}*$/u

const IsName = () =>
  applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)),
    IsString(),
    MaxLength(NAME_MAX_LENGTH),
    Matches(COMPARABLE_TEXT, { message: '$property must have a letter or a number, and no control characters' })
  )

const IsId = () => applyDecorators(IsInt(), Min(1), Max(INT_COLUMN_MAX))

export class CreateNyaaNameDto {
  @ApiProperty({ example: 'Hitozuma no Kuchibiru wa Kan Chuuhai no Aji ga Shite' })
  @IsName()
  name: string

  @ApiProperty({ example: 460217 })
  @IsId()
  tvdbId: number

  @ApiProperty({ example: 'Chuhai Lips: Canned Flavor of Married Women', description: 'Name of the series in Sonarr' })
  @IsName()
  seriesTitle: string
}

export class ListNyaaNamesDto {
  @ApiPropertyOptional({ description: 'Only the names of this series' })
  @IsOptional()
  @Type(() => Number)
  @IsId()
  tvdbId?: number
}

export class PreviewNyaaNameDto {
  @ApiProperty()
  @IsName()
  name: string
}

export class NyaaNameIdDto {
  @ApiProperty()
  @Type(() => Number)
  @IsId()
  id: number
}
