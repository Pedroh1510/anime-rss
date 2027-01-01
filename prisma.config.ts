import { defineConfig } from 'prisma/config'

import { EXTERNAL_TABLES } from './src/infra/database/external-tables'

/**
 * The external tables exist in production but not in schema.prisma. Without this, `prisma migrate dev` would take them
 * for leftovers and write a DROP TABLE into the next migration.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  experimental: { externalTables: true },
  tables: { external: EXTERNAL_TABLES.map((name) => `public.${name}`) },
})
