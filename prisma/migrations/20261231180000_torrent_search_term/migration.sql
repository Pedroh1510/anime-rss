-- Termo de busca of each Lançamento, kept out of the title.
-- Only adds an empty column: the app version that runs until the deploy does not see it and keeps working, so run it
-- before the deploy; the new version does not work without it. It can run again.
-- The terms already stored in the titles are moved by src/scripts/split-search-term, after the deploy.
ALTER TABLE "Torrent" ADD COLUMN IF NOT EXISTS "searchTerm" TEXT;
