-- Add CHECK constraints to `records`:
--   price  > 0
--   rating BETWEEN 1 AND 5 (nullable; NULL is allowed)
--
-- SQLite cannot add CHECK via ALTER TABLE, so we rebuild the table.
-- Table is empty at this point so the INSERT...SELECT is effectively free.
-- Foreign-key handling: PRAGMA foreign_keys is implicit OFF inside the
-- Prisma CLI's migration transaction, so we don't need to toggle it here.

-- 1. Create the new table with the same columns + CHECK constraints.
CREATE TABLE "records_new" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "wineId" TEXT NOT NULL,
    "tastingDate" DATETIME NOT NULL,
    "price" REAL NOT NULL CHECK ("price" > 0),
    "purchasePlace" TEXT,
    "rating" INTEGER CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5),
    "notes" TEXT,
    "photoKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "records_wineId_fkey" FOREIGN KEY ("wineId") REFERENCES "wines" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 2. Copy any existing rows (none expected at this migration point).
INSERT INTO "records_new" (
    "id", "wineId", "tastingDate", "price", "purchasePlace",
    "rating", "notes", "photoKey", "createdAt", "updatedAt"
)
SELECT
    "id", "wineId", "tastingDate", "price", "purchasePlace",
    "rating", "notes", "photoKey", "createdAt", "updatedAt"
FROM "records";

-- 3. Swap names.
DROP TABLE "records";
ALTER TABLE "records_new" RENAME TO "records";

-- 4. Recreate the timeline/price-trend index (dropped with the old table).
CREATE INDEX "records_wineId_tastingDate_idx" ON "records"("wineId", "tastingDate" DESC);
