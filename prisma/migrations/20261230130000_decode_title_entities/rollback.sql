-- Undoes migration.sql from its backup table, which stays. Run it by hand; Prisma ignores this file.
-- Restores the titles, and the size and date of the rows without infohash (the only ones a merge changes).
BEGIN;

LOCK TABLE "Torrent" IN ACCESS EXCLUSIVE MODE;

DROP INDEX "Torrent_title_without_infohash_key";

UPDATE "Torrent" AS t
SET title = b.title,
    size = CASE WHEN b.infohash IS NULL THEN b.size ELSE t.size END,
    "pubDate" = CASE WHEN b.infohash IS NULL THEN b."pubDate" ELSE t."pubDate" END
FROM "Torrent_backup_entidades_20261230" AS b WHERE t.id = b.id;

-- Only merged rows come back; one with infohash that is missing was deleted by something else.
INSERT INTO "Torrent" (id, magnet, title, infohash, "pubDate", size)
SELECT b.id, b.magnet, b.title, b.infohash, b."pubDate", b.size
FROM "Torrent_backup_entidades_20261230" AS b
WHERE b.infohash IS NULL AND NOT EXISTS (SELECT 1 FROM "Torrent" AS t WHERE t.id = b.id);

CREATE UNIQUE INDEX "Torrent_title_without_infohash_key" ON "Torrent"("title") WHERE "infohash" IS NULL;

COMMIT;
