-- Turns the HTML entities stored in "Torrent"."title" into characters, once, like decodeEntryTitle
-- (src/utils/title-entities.ts) now does on arrival. Covers every numeric entity (decimal and hex) and the named
-- ones listed in named_entity; any other stays as it is and is counted in the final NOTICE.
-- One transaction, so it is all or nothing. It can run again: titles it already converted are not converted twice,
-- and the ones the previous app version stored until the deploy are. rollback.sql undoes it.
BEGIN;

-- This file has characters outside ASCII, whatever the client's locale is.
SET LOCAL client_encoding = 'UTF8';

LOCK TABLE "Torrent" IN ACCESS EXCLUSIVE MODE;

CREATE TEMP TABLE named_entity (name TEXT PRIMARY KEY, value TEXT NOT NULL) ON COMMIT DROP;
INSERT INTO named_entity VALUES
  ('quot', '"'), ('apos', ''''), ('amp', '&'), ('lt', '<'), ('gt', '>'), ('nbsp', U&'\00A0'),
  ('lsquo', '‘'), ('rsquo', '’'), ('ldquo', '“'), ('rdquo', '”'), ('laquo', '«'), ('raquo', '»'),
  ('ndash', '–'), ('mdash', '—'), ('hellip', '…'), ('middot', '·'), ('bull', '•'), ('times', '×'),
  ('deg', '°'), ('copy', '©'), ('reg', '®'), ('trade', '™'), ('hearts', '♥'), ('star', '☆'), ('starf', '★');

-- Zero, surrogates and values past U+10FFFF are not characters; 128-159 are control codes HTML remaps.
CREATE FUNCTION pg_temp.code_point(code INT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN code BETWEEN 1 AND 127 OR code BETWEEN 160 AND 55295 OR code BETWEEN 57344 AND 1114111
              THEN chr(code) END
$$;

CREATE FUNCTION pg_temp.decode_entity(token TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    CASE WHEN token ~* '^&#x[0-9a-f]{1,6};$'
           THEN pg_temp.code_point(('x' || lpad(rtrim(substr(token, 4), ';'), 8, '0'))::bit(32)::int)
         WHEN token ~ '^&#[0-9]{1,7};$' THEN pg_temp.code_point(rtrim(substr(token, 3), ';')::int)
         WHEN token ~ '^&.+;$' THEN (SELECT value FROM named_entity WHERE name = btrim(token, '&;')) END,
    token)
$$;

-- Splits the title into entities, loose "&" and plain text, so what an entity turns into is never read again.
CREATE FUNCTION pg_temp.decode_title(title TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT string_agg(pg_temp.decode_entity(token[1]), '' ORDER BY position)
  FROM regexp_matches(title, '(&#?[0-9a-z]+;|&|[^&]+)', 'gi') WITH ORDINALITY AS t(token, position)
$$;

CREATE TABLE IF NOT EXISTS "Torrent_backup_entidades_20261230" AS SELECT * FROM "Torrent" WITH NO DATA;

CREATE TEMP TABLE decoded ON COMMIT DROP AS
SELECT t.id, pg_temp.decode_title(t.title) AS title
FROM "Torrent" AS t
WHERE t.title ~* '&(#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);'
  -- Second run: this title is what the first one wrote.
  AND NOT EXISTS (
    SELECT 1 FROM "Torrent_backup_entidades_20261230" AS b
    WHERE b.id = t.id AND pg_temp.decode_title(b.title) = t.title
  );

-- Rows without infohash are identified by title: the ones that end up with the same title become one, keeping the
-- lowest id, the largest size and the oldest date, as in the infohash migration.
CREATE TEMP TABLE merged ON COMMIT DROP AS
SELECT min(t.id) AS id, array_agg(t.id) AS ids, max(t.size) AS size, min(t."pubDate") AS "pubDate"
FROM "Torrent" AS t LEFT JOIN decoded AS d USING (id)
WHERE t.infohash IS NULL
GROUP BY COALESCE(d.title, t.title) HAVING count(*) > 1;

-- An id already there keeps its first copy, the original one.
INSERT INTO "Torrent_backup_entidades_20261230"
SELECT t.* FROM "Torrent" AS t
WHERE (t.id IN (SELECT id FROM decoded) OR t.id IN (SELECT unnest(ids) FROM merged))
  AND NOT EXISTS (SELECT 1 FROM "Torrent_backup_entidades_20261230" AS b WHERE b.id = t.id);

DELETE FROM "Torrent" AS t USING merged AS m WHERE t.id = ANY (m.ids) AND t.id <> m.id;

-- Uniqueness is checked row by row during an UPDATE; a title another row is about to leave would fail.
DROP INDEX "Torrent_title_without_infohash_key";
UPDATE "Torrent" AS t SET title = d.title FROM decoded AS d WHERE t.id = d.id AND t.title <> d.title;
UPDATE "Torrent" AS t SET size = m.size, "pubDate" = m."pubDate" FROM merged AS m WHERE t.id = m.id;
CREATE UNIQUE INDEX "Torrent_title_without_infohash_key" ON "Torrent"("title") WHERE "infohash" IS NULL;

DO $$
BEGIN
  RAISE NOTICE 'titles read: %, rows removed by merges: %, titles that still look like they have an entity: %',
    (SELECT count(*) FROM decoded),
    (SELECT COALESCE(sum(cardinality(ids) - 1), 0) FROM merged),
    (SELECT count(*) FROM "Torrent" WHERE title ~* '&(#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);');
END $$;

DROP FUNCTION pg_temp.decode_title(TEXT);
DROP FUNCTION pg_temp.decode_entity(TEXT);
DROP FUNCTION pg_temp.code_point(INT);

COMMIT;
