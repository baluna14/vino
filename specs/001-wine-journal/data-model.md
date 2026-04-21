# Phase 1 Data Model: Wine Journal (MVP)

**Feature**: Wine Journal (`001-wine-journal`)
**Date**: 2026-04-20

Two entities (`Wine`, `Record`) persisted in **SQLite** via Prisma. Identity and
validation rules trace back to specific FRs.

---

## Entities

### Wine

A unique wine in the user's library, identified by `(normalizedName, vintage)`.

| Field            | Type             | Required | Notes                                                                                        | Source |
|------------------|------------------|----------|----------------------------------------------------------------------------------------------|--------|
| `id`             | TEXT (UUID)      | yes      | Primary key.                                                                                 | —      |
| `displayName`    | TEXT             | yes      | Spelling from the wine's first-ever record; immutable on subsequent differing spellings.     | FR-004a |
| `normalizedName` | TEXT             | yes      | Lowercased, diacritic-stripped, whitespace-collapsed form of `displayName`. Indexed.         | FR-004, FR-006 |
| `vintage`        | INTEGER (nullable) | no     | Year. NULL allowed for non-vintage bottles.                                                  | FR-001 |
| `coverPhotoKey`  | TEXT (nullable)  | no       | File name of the representative photo (relative to `./data/photos/`).                        | FR-014 |
| `createdAt`      | DATETIME         | yes      | Default `CURRENT_TIMESTAMP`.                                                                 | —      |

**Uniqueness**: UNIQUE `(normalizedName, vintage)`.
**Indexes**: index on `normalizedName` for `LIKE '%q%'` search. SQLite's `LIKE` is case-insensitive for ASCII by default; because we match against an already-lowercased column the behavior is deterministic.

**Lifecycle**:
- Created implicitly when a record is saved with a new `(normalizedName, vintage)` key.
- Auto-deleted when the last record referencing it is deleted (FR-023).
- Not directly editable by the user in v1 (FR-024).

---

### Record

A single purchase/tasting event attached to a Wine.

| Field           | Type               | Required | Notes                                                              | Source |
|-----------------|--------------------|----------|--------------------------------------------------------------------|--------|
| `id`            | TEXT (UUID)        | yes      | Primary key.                                                        | —      |
| `wineId`        | TEXT (UUID)        | yes      | FK → `wines.id`, ON DELETE CASCADE.                                 | —      |
| `tastingDate`   | DATE (TEXT ISO)    | yes      | Default: insertion date when omitted.                               | spec Assumptions |
| `price`         | REAL               | yes      | Stored as float; application enforces > 0.                          | FR-002, FR-017 |
| `purchasePlace` | TEXT (nullable)    | no       | Free-form.                                                          | FR-001 |
| `rating`        | INTEGER (nullable) | no       | 1–5 when non-null.                                                  | FR-001, FR-018 |
| `notes`         | TEXT (nullable)    | no       | Free-form tasting notes.                                            | FR-001 |
| `photoKey`      | TEXT (nullable)    | no       | File name on disk under `./data/photos/`. One photo per record.     | FR-001 (clarified) |
| `createdAt`     | DATETIME           | yes      | Default `CURRENT_TIMESTAMP`.                                        | —      |
| `updatedAt`     | DATETIME           | yes      | Prisma `@updatedAt`.                                                | FR-021 |

**Indexes**: `(wineId, tastingDate DESC)` — supports timeline (FR-010) and price trend (FR-011).

**Validation (Zod at the handler boundary; DB CHECK where SQLite supports it)**:
- `price > 0` (FR-017). SQLite CHECK + Zod.
- `rating` ∈ {1,2,3,4,5} when non-null (FR-018). SQLite CHECK + Zod.
- `displayName` required, non-empty after trim (FR-002).
- Vintage, if provided, 1900 ≤ y ≤ current year + 2 warns only; >+2 is still allowed to save.

**State transitions**:

```
(none) ──create──► ACTIVE ──edit──► ACTIVE
                      │
                      └──delete──► (none)
                                    │
                                    └─ if last record of wine, wine deleted too
```

Name/vintage edits re-key the record and may merge it into another wine (research.md §R3).

---

## Entity Relationship

```
Wine 1 ─── * Record
     │         │
     │         └── photoKey → ./data/photos/<key>
     └── coverPhotoKey → ./data/photos/<key>
```

- Exactly one Wine per Record.
- A Wine with zero Records cannot persist (enforced by `lib/records.ts`).

---

## Derived Views (computed at read time)

### Price trend (per wine)

```sql
SELECT tastingDate, price FROM Record WHERE wineId = ? ORDER BY tastingDate ASC;
```

Fewer than 2 rows → frontend renders "데이터 부족" and list only.

### Wine search result grouping (FR-006)

```sql
SELECT *
FROM Wine
WHERE normalizedName LIKE ?     -- pattern: '%' || normalized_query || '%'
ORDER BY normalizedName, vintage;
```

Handler groups rows by `normalizedName` before returning JSON.

---

## Prisma schema (`prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

model Wine {
  id              String   @id @default(uuid())
  displayName     String
  normalizedName  String
  vintage         Int?
  coverPhotoKey   String?
  createdAt       DateTime @default(now())
  records         Record[]

  @@unique([normalizedName, vintage])
  @@index([normalizedName])
  @@map("wines")
}

model Record {
  id             String   @id @default(uuid())
  wineId         String
  wine           Wine     @relation(fields: [wineId], references: [id], onDelete: Cascade)
  tastingDate    DateTime
  price          Float
  purchasePlace  String?
  rating         Int?
  notes          String?
  photoKey       String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([wineId, tastingDate(sort: Desc)])
  @@map("records")
}
```

Raw-SQL CHECK constraints added via a follow-up migration
(`prisma/migrations/20260421021955_add_record_checks/migration.sql`).
Prisma 5 can't emit CHECK constraints natively, and SQLite can't
add CHECK via `ALTER TABLE`, so the records table is rebuilt with
the constraints in place. (The table is empty at migration time,
making the rebuild effectively free; doing it before rows exist
is the right time.)

```sql
-- 1. Create the new table with identical columns + CHECK constraints.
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

-- 2. Copy rows (none expected at this point).
INSERT INTO "records_new" SELECT * FROM "records";

-- 3. Swap names.
DROP TABLE "records";
ALTER TABLE "records_new" RENAME TO "records";

-- 4. Recreate the (wineId, tastingDate DESC) index dropped with the old table.
CREATE INDEX "records_wineId_tastingDate_idx" ON "records"("wineId", "tastingDate" DESC);
```

Native CHECK constraints are shorter than the BEFORE INSERT /
UPDATE trigger approach this document originally described,
enforced by the engine (not an interpreter hop), and expressed in
one place on the column rather than in four separate triggers.
