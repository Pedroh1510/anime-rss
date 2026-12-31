-- Undoes src/scripts/split-search-term from its backup table, which stays, to go back to the app version that finds a
-- release only by its title. Run it by hand, after that version is deployed; Prisma ignores this file.
-- The column stays, empty: that version does not see it.
BEGIN;

LOCK TABLE "Torrent" IN ACCESS EXCLUSIVE MODE;

DROP INDEX "Torrent_title_without_infohash_key";

-- What the script changed goes back as it was; size, date and marker only change in a merge, without infohash.
UPDATE "Torrent" AS t
SET title = b.title,
    "searchTerm" = NULL,
    size = CASE WHEN b.infohash IS NULL THEN b.size ELSE t.size END,
    "pubDate" = CASE WHEN b.infohash IS NULL THEN b."pubDate" ELSE t."pubDate" END,
    "languageMarker" = CASE WHEN b.infohash IS NULL THEN b."languageMarker" ELSE t."languageMarker" END
FROM "Torrent_backup_prefixo_20261231" AS b
WHERE t.id = b.id AND (t.title <> b.title OR b.infohash IS NULL);

-- What the new app version stored gets the term in front, as the old one would have written it.
UPDATE "Torrent" SET title = "searchTerm" || ' ' || title, "searchTerm" = NULL WHERE "searchTerm" IS NOT NULL;

-- Only merged rows come back; one with infohash that is missing was deleted by something else.
INSERT INTO "Torrent" (id, magnet, title, infohash, "pubDate", size, "languageMarker")
SELECT b.id, b.magnet, b.title, b.infohash, b."pubDate", b.size, b."languageMarker"
FROM "Torrent_backup_prefixo_20261231" AS b
WHERE b.infohash IS NULL AND NOT EXISTS (SELECT 1 FROM "Torrent" AS t WHERE t.id = b.id);

CREATE UNIQUE INDEX "Torrent_title_without_infohash_key" ON "Torrent"("title") WHERE "infohash" IS NULL;

COMMIT;
