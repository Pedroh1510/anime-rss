-- A Lançamento is now identified by the magnet's infohash instead of the title.
-- Backs the table up, fills "infohash", merges duplicated rows and cleans the titles.
-- One transaction, so it is all or nothing with `prisma migrate deploy` and with `psql -v ON_ERROR_STOP=1 -f`.
BEGIN;

LOCK TABLE "Torrent" IN ACCESS EXCLUSIVE MODE;

CREATE TABLE "Torrent_backup_20261230" AS SELECT * FROM "Torrent";

ALTER TABLE "Torrent" ADD COLUMN "infohash" TEXT;
-- Different torrents may share a title, so it is no longer unique (see the partial index at the end).
DROP INDEX "Torrent_title_key";

CREATE FUNCTION pg_temp.base32_to_hex(hash TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT string_agg(to_hex(substr(bits, n, 4)::bit(4)::int), '' ORDER BY n)
  FROM (
    SELECT string_agg((position(substr(hash, i, 1) IN 'abcdefghijklmnopqrstuvwxyz234567') - 1)::bit(5)::text, '' ORDER BY i) AS bits
    FROM generate_series(1, 32) AS i
  ) AS decoded, generate_series(1, 157, 4) AS n
$$;

-- Trackers are compared decoded; only the characters a tracker URL escapes matter here.
CREATE FUNCTION pg_temp.tracker_key(param TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(param, '^tr(\.\d+)?=', '', 'i'),
    '%3a', ':', 'gi'), '%2f', '/', 'gi'), '%3f', '?', 'gi'), '%3d', '=', 'gi'), '%26', '&', 'gi')
$$;

-- infohash follows infohashOf (src/utils/release-identity.ts): 40 hex chars, or 32 base32 chars turned into hex.
-- "[object Object] " came from a filter object used as the search term; the leading space, from the Varredura.
-- MATERIALIZED keeps Postgres from running the regexes again for every use of their result (42 s instead of 1 s).
CREATE TEMP TABLE release ON COMMIT DROP AS
WITH parsed AS MATERIALIZED (
  SELECT id, magnet, title, "pubDate", size,
         substring(lower(magnet) FROM 'urn:btih:([0-9a-z]+)') AS btih,
         regexp_replace(regexp_replace(title, '^\s*(\[object Object\]\s*)*', ''), '\s+$', '') AS clean_title
  FROM "Torrent_backup_20261230"
), identified AS MATERIALIZED (
  SELECT id, magnet, title, "pubDate", size, clean_title,
         CASE WHEN btih ~ '^[0-9a-f]{40}$' THEN btih
              WHEN btih ~ '^[a-z2-7]{32}$' THEN pg_temp.base32_to_hex(btih) END AS infohash
  FROM parsed
)
SELECT *, COALESCE(infohash, 'title:' || clean_title) AS identity FROM identified;
CREATE INDEX ON release (identity);
ANALYZE release;

-- Position 1 is the title (and magnet) each group keeps:
--   1st: a title that is another title of the group with something in front, i.e. with the term;
--   2nd: a title that does not start with "[" (nor with a space) when another one of the group does;
--   ties and groups without a term: the oldest row.
CREATE TEMP TABLE ranked ON COMMIT DROP AS
SELECT r.*,
       row_number() OVER (
         PARTITION BY r.identity
         ORDER BY has_known_original DESC,
                  (r.title = r.clean_title AND r.clean_title NOT LIKE '[%' AND g.has_bracket) DESC,
                  r.id
       ) AS position
FROM release AS r
JOIN (
  SELECT identity, bool_or(clean_title LIKE '[%') AS has_bracket
  FROM release GROUP BY identity HAVING count(*) > 1
) AS g USING (identity)
CROSS JOIN LATERAL (
  SELECT EXISTS (
    SELECT 1 FROM release AS o
    WHERE o.identity = r.identity
      AND right(r.clean_title, length(o.clean_title) + 1) = ' ' || o.clean_title
  ) AS has_known_original
) AS term;

-- The lowest id stays: ids are arrival order and the feed sorts by id desc, so a merge never resurfaces an old release.
CREATE TEMP TABLE merged ON COMMIT DROP AS
SELECT identity, min(id) AS id, max(size) AS size, min("pubDate") AS "pubDate",
       max(clean_title) FILTER (WHERE position = 1) AS title,
       max(magnet) FILTER (WHERE position = 1) AS magnet,
       max(infohash) AS infohash
FROM ranked GROUP BY identity;

-- Same output as mergeTrackers: the chosen magnet without its trackers, then every tracker of the group once.
CREATE TEMP TABLE merged_tracker ON COMMIT DROP AS
SELECT identity, string_agg('&' || param, '' ORDER BY position, ord) AS trackers
FROM (
  SELECT DISTINCT ON (identity, pg_temp.tracker_key(param)) identity, param, position, ord
  FROM ranked, regexp_split_to_table(magnet, '&') WITH ORDINALITY AS p(param, ord)
  WHERE infohash IS NOT NULL AND param ~* '^tr(\.\d+)?='
  ORDER BY identity, pg_temp.tracker_key(param), position, ord
) AS tracker
GROUP BY identity;

UPDATE merged AS m
SET magnet = regexp_replace(m.magnet, '&tr(\.\d+)?=[^&]*', '', 'gi') || t.trackers
FROM merged_tracker AS t WHERE t.identity = m.identity;

DELETE FROM "Torrent" AS t
USING ranked AS r JOIN merged AS m USING (identity)
WHERE t.id = r.id AND r.id <> m.id;

UPDATE "Torrent" AS t
SET title = m.title, magnet = m.magnet, size = m.size, "pubDate" = m."pubDate", infohash = m.infohash
FROM merged AS m WHERE t.id = m.id;

UPDATE "Torrent" AS t
SET title = r.clean_title, infohash = r.infohash
FROM release AS r
WHERE t.id = r.id AND NOT EXISTS (SELECT 1 FROM merged AS m WHERE m.id = t.id);

CREATE UNIQUE INDEX "Torrent_infohash_key" ON "Torrent"("infohash");
-- Rows without infohash are still identified by title. Prisma cannot declare partial indexes in the schema.
CREATE UNIQUE INDEX "Torrent_title_without_infohash_key" ON "Torrent"("title") WHERE "infohash" IS NULL;
-- The app version that runs until the deploy does not know the column: refuse its rows instead of storing
-- releases without identity, which would become duplicates. The next Varredura brings them back.
ALTER TABLE "Torrent" ADD CONSTRAINT "Torrent_infohash_filled"
  CHECK ("infohash" IS NOT NULL OR "magnet" !~* 'urn:btih:([0-9a-f]{40}|[a-z2-7]{32})(?![0-9a-z])');

DROP FUNCTION pg_temp.base32_to_hex(TEXT);
DROP FUNCTION pg_temp.tracker_key(TEXT);

COMMIT;
