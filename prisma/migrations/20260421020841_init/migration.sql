-- CreateTable
CREATE TABLE "wines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "vintage" INTEGER,
    "coverPhotoKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "wineId" TEXT NOT NULL,
    "tastingDate" DATETIME NOT NULL,
    "price" REAL NOT NULL,
    "purchasePlace" TEXT,
    "rating" INTEGER,
    "notes" TEXT,
    "photoKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "records_wineId_fkey" FOREIGN KEY ("wineId") REFERENCES "wines" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "wines_normalizedName_idx" ON "wines"("normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "wines_normalizedName_vintage_key" ON "wines"("normalizedName", "vintage");

-- CreateIndex
CREATE INDEX "records_wineId_tastingDate_idx" ON "records"("wineId", "tastingDate" DESC);
