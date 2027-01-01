import { defineConfig } from 'prisma/config'

import { DATA_BACKUP_TABLES } from './src/infra/database/data-backup-tables'

/**
 * The backup tables left by data migrations are not in schema.prisma. Without this, `prisma migrate dev` would take
 * them for leftovers and write a DROP TABLE into the next migration.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  experimental: { externalTables: true },
  tables: { external: DATA_BACKUP_TABLES.map((name) => `public.${name}`) },
})
