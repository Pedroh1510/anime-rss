-- Nomes no Nyaa: other names of a Sonarr series in the releases.
-- Only adds an empty table: the app version that runs until the deploy does not see it and keeps working.
CREATE TABLE "NyaaName" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "tvdbId" INTEGER NOT NULL,
    "seriesTitle" TEXT NOT NULL,

    CONSTRAINT "NyaaName_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NyaaName_nameKey_key" ON "NyaaName"("nameKey");
