/** Full copies that past data migrations of this app left behind. */
const DATA_MIGRATION_COPIES = [
  'Torrent_backup_20261230',
  'Torrent_backup_entidades_20261230',
  'Torrent_backup_prefixo_20261231',
]

/** Leftovers of an old manga feature of this app (commit 9af20a9, 2024), created by `prisma db push`. */
const OLD_MANGA_TABLES = ['Mangas', 'MangasCatalog', 'Chapters', 'SiteManga', 'SiteMangaSelector']

/**
 * Tables that exist in the production database and that the app does not use. They hold data, so nothing here may
 * drop or change them: Prisma ignores them (prisma.config.ts) and the backup made before migrations leaves them out.
 */
export const EXTERNAL_TABLES = [...DATA_MIGRATION_COPIES, ...OLD_MANGA_TABLES]
