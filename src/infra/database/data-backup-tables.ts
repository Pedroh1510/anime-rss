/**
 * Full copies that past data migrations left in the database. They are not app tables: Prisma must not touch them
 * (prisma.config.ts) and the backup made before migrations leaves them out.
 */
export const DATA_BACKUP_TABLES = [
  'Torrent_backup_20261230',
  'Torrent_backup_entidades_20261230',
  'Torrent_backup_prefixo_20261231',
]
