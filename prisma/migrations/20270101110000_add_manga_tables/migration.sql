-- Tables that reached production through `prisma db push` and that no migration created.
-- Production already has them: there this migration is only marked as applied (see the README).

-- CreateTable
CREATE TABLE "Mangas" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "idSiteManga" INTEGER,

    CONSTRAINT "Mangas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MangasCatalog" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "idSiteManga" INTEGER,

    CONSTRAINT "MangasCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteManga" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "autoDownload" BOOLEAN NOT NULL DEFAULT false,
    "url" TEXT,
    "cookie" TEXT,

    CONSTRAINT "SiteManga_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteMangaSelector" (
    "id" SERIAL NOT NULL,
    "idSiteManga" INTEGER NOT NULL,
    "nextPage" TEXT,
    "content" TEXT,
    "ep" TEXT,
    "image" TEXT,
    "numberPage" TEXT,
    "epName" TEXT,
    "moreEp" TEXT,
    "contentName" TEXT,
    "more" TEXT,
    "pageNumber" TEXT,
    "contentFilterAll" TEXT,
    "contentFilterAccept" TEXT,
    "nextButton" TEXT,
    "selectModeKey" TEXT,
    "selectModeValue" TEXT,
    "nextPageEp" TEXT,
    "numberPageEp" TEXT,

    CONSTRAINT "SiteMangaSelector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chapters" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "images" TEXT[],
    "mangaId" INTEGER NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error" BOOLEAN NOT NULL DEFAULT false,
    "filePath" TEXT,

    CONSTRAINT "Chapters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Mangas_name_key" ON "Mangas"("name");

-- CreateIndex
CREATE UNIQUE INDEX "MangasCatalog_name_idSiteManga_link_key" ON "MangasCatalog"("name", "idSiteManga", "link");

-- CreateIndex
CREATE UNIQUE INDEX "SiteManga_name_key" ON "SiteManga"("name");

-- CreateIndex
CREATE UNIQUE INDEX "SiteMangaSelector_idSiteManga_key" ON "SiteMangaSelector"("idSiteManga");

-- CreateIndex
CREATE UNIQUE INDEX "Chapters_name_mangaId_key" ON "Chapters"("name", "mangaId");

-- AddForeignKey
ALTER TABLE "Mangas" ADD CONSTRAINT "Mangas_idSiteManga_fkey" FOREIGN KEY ("idSiteManga") REFERENCES "SiteManga"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MangasCatalog" ADD CONSTRAINT "MangasCatalog_idSiteManga_fkey" FOREIGN KEY ("idSiteManga") REFERENCES "SiteManga"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteMangaSelector" ADD CONSTRAINT "SiteMangaSelector_idSiteManga_fkey" FOREIGN KEY ("idSiteManga") REFERENCES "SiteManga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chapters" ADD CONSTRAINT "Chapters_mangaId_fkey" FOREIGN KEY ("mangaId") REFERENCES "Mangas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
