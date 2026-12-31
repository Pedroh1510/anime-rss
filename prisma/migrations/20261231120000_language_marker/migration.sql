-- Marcador de idioma of each Lançamento, and the release groups that always subtitle in English.
-- Only adds and fills: the app version that runs until the deploy does not see the new column or table and keeps
-- working. Run it again after the deploy, to fill the rows that version stored in between; a second run changes
-- neither markers already filled nor the list of groups. One transaction, so it is all or nothing.
BEGIN;

ALTER TABLE "Torrent" ADD COLUMN IF NOT EXISTS "languageMarker" TEXT;

CREATE TABLE IF NOT EXISTS "EnglishGroups" (
  "id" SERIAL NOT NULL,
  "tag" TEXT NOT NULL,
  CONSTRAINT "EnglishGroups_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EnglishGroups_tag_key" ON "EnglishGroups"("tag");

-- Only into an empty table, so a second run does not bring back a group that was removed.
INSERT INTO "EnglishGroups" ("tag")
SELECT tag
FROM unnest(ARRAY['SubsPlease', 'Erai-raws', 'ToonsHub', 'VARYG', 'EMBER', 'ASW', 'Judas']) WITH ORDINALITY AS g(tag, n)
WHERE NOT EXISTS (SELECT 1 FROM "EnglishGroups")
ORDER BY n;

-- Same patterns and same answer as markerOfTrustedTitle (src/utils/language-marker.ts).
CREATE FUNCTION pg_temp.has_dub_sign(title TEXT) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  gap CONSTANT TEXT := '[ .:)-]*';
  subtitle CONSTANT TEXT := '(?:sub|legenda)';
  pt CONSTANT TEXT := '(?<![a-z0-9])(?:pt[ .(-]?br|pt-bt|por-br|portugues[a-z]*|brazilian)(?![a-z0-9])';
  dub CONSTANT TEXT := '(?<![a-z0-9])(?:dub(?:s|bed)?)(?![a-z0-9])';
  audio CONSTANT TEXT := '(?<![a-z0-9])(?:audios?)(?![a-z0-9])';
  -- Without accents or case, and with "_" as a space
  text_ CONSTANT TEXT := replace(lower(regexp_replace(normalize(title, NFD), '[\u0300-\u036f]', '', 'g')), '_', ' ');
  -- "Dual Audio PT-BR" does not say that Portuguese is one of the audios
  single_audio CONSTANT TEXT := regexp_replace(text_, '(?:dual|multi|triple|quad)[ .-]*audios?', '', 'g');
BEGIN
  RETURN text_ ~ '(?<![a-z0-9])(?:dublado)(?![a-z0-9])'
    OR text_ ~ (dub || gap || pt || '(?!' || gap || subtitle || ')')
    OR text_ ~ (pt || gap || dub)
    OR single_audio ~ (audio || '(?:(?!' || subtitle || ')[^()\[\]{}|])*' || pt || '(?!' || gap || subtitle || ')')
    OR single_audio ~ (pt || gap || audio || '(?= *(?:$|[()\[\]{}|,+/&]))')
    OR (text_ ~ dub AND text_ ~ pt
        AND text_ !~ (pt || gap || subtitle) AND text_ !~ (subtitle || '[a-z]*' || gap || pt));
END
$$;

-- Every stored row was accepted for being in Portuguese.
UPDATE "Torrent"
SET "languageMarker" = CASE WHEN pg_temp.has_dub_sign(title) THEN 'Dublado PT-BR' ELSE 'Legenda PT-BR' END
WHERE "languageMarker" IS NULL;

DROP FUNCTION pg_temp.has_dub_sign(TEXT);

COMMIT;
