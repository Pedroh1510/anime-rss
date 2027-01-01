import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'

import { hasNyaaName, nameKey } from '../../utils/nyaa-name'
import { CreateNyaaNameDto } from './dto/nyaa-name.dto'
import { NyaaNameRepository } from './nyaa-name.repository'

const PREVIEW_EXAMPLES = 10
// The ids become parameters of one query, and Postgres takes at most 32767. Only a name made of a very common word
// gets here; the oldest releases are then left out.
const MAX_RELEASE_IDS = 30_000

@Injectable()
export class NyaaNameService {
  constructor(private readonly repository: NyaaNameRepository) {}

  async list(tvdbId?: number) {
    return this.repository.list(tvdbId)
  }

  async create({ name, tvdbId, seriesTitle }: CreateNyaaNameDto) {
    const key = nameKey(name)
    const created = await this.repository.create({ name, nameKey: key, tvdbId, seriesTitle })
    if (created) return created

    const existing = await this.repository.findByKey(key)
    const owner = existing ? ` for ${existing.seriesTitle} (tvdbId ${existing.tvdbId})` : ''
    throw new ConflictException(`Name "${name}" already exists${owner}`)
  }

  async delete(id: number): Promise<void> {
    const isDeleted = await this.repository.delete(id)
    if (!isDeleted) throw new NotFoundException(`Nyaa name ${id} not found`)
  }

  /** How many stored releases have the name, and the titles of the newest ones. */
  async preview(name: string) {
    const releases = await this.releasesWith([name])
    return { total: releases.length, examples: releases.slice(0, PREVIEW_EXAMPLES).map(({ title }) => title) }
  }

  /** Ids of the stored releases that have any of the names. */
  async releaseIds(names: string[]): Promise<number[]> {
    const releases = await this.releasesWith(names)
    return releases.slice(0, MAX_RELEASE_IDS).map(({ id }) => id)
  }

  private async releasesWith(names: string[]) {
    const candidates = await this.repository.findCandidates(names)
    return candidates.filter(({ title }) => names.some((name) => hasNyaaName(title, name)))
  }
}
