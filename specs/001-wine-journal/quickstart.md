# Quickstart: Wine Journal (MVP, local-only)

**Feature**: Wine Journal (`001-wine-journal`)
**Audience**: Developers running or reviewing the feature locally.

---

## Prerequisites

- Node.js 20 LTS
- pnpm (or npm/yarn)

That's it. No Docker, no Postgres, no S3, no MinIO.

## 1. One-time setup

```bash
pnpm install
cp .env.example .env.local          # sets DATABASE_URL="file:./data/wine-journal.db"
pnpm prisma migrate deploy          # creates ./data/wine-journal.db and schema
mkdir -p data/photos                # where uploaded photos live
```

## 2. Run the app

```bash
pnpm dev                            # http://localhost:3000
```

First boot is idempotent: if `./data/wine-journal.db` or `./data/photos/` already exist,
nothing is overwritten.

## 3. Smoke-test the golden path (User Story 1)

```bash
# Open the wine list; expect empty state
open http://localhost:3000

# Upload a photo (multipart) and save its returned key:
curl -s -X POST localhost:3000/api/photos \
  -F "file=@./example.jpg" | tee upload.json
# → {"photoKey":"ab12cd34.jpg"}

# Create the wine with its first record:
curl -s -X POST localhost:3000/api/wines \
  -H "content-type: application/json" \
  -d '{
    "name":"Chateau Margaux",
    "vintage":2018,
    "record":{"tastingDate":"2026-04-15","price":"950.00","rating":5,"notes":"Silky.",
              "photoKey":"ab12cd34.jpg"}
  }'
```

Expect `201` with `{ wine, record }`. Reloading the home page shows the wine card.

## 4. Verify User Story 2 (record-on-existing-wine)

```bash
curl -s "localhost:3000/api/wines?q=chateau"    # expect the margaux group
curl -s -X POST localhost:3000/api/wines/$WINE_ID/records \
  -H "content-type: application/json" \
  -d '{"tastingDate":"2026-04-18","price":"940.00","rating":4}'
```

Open `http://localhost:3000/wines/$WINE_ID` → timeline shows 2 entries, price trend plots
a 2-point line.

## 5. Verify cascading delete

```bash
curl -s -X DELETE localhost:3000/api/records/$RECORD_ID_1
curl -s -X DELETE localhost:3000/api/records/$RECORD_ID_2
# Second response: { "wineDeleted": true, "wineId": "…" }
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/api/wines/$WINE_ID   # 404
```

## 6. Run the tests

```bash
pnpm vitest run
```

Expected to cover:
- `tests/unit/normalize.test.ts` — the identity-rule contract (case/whitespace/accents).
- `tests/unit/records-cascade.test.ts` — delete-last-record removes the wine; edit-rekeys
  may merge into another wine.
- `tests/unit/schemas.test.ts` — Zod rejects negative price, out-of-range rating,
  missing name.

No Playwright, no integration harness in MVP.

## 7. Common tasks

| Task | Command |
|------|---------|
| Reset DB | `rm -rf data/ && pnpm prisma migrate deploy && mkdir -p data/photos` |
| Inspect DB | `pnpm prisma studio` |
| New migration | `pnpm prisma migrate dev --name <slug>` |
| Regenerate client | `pnpm prisma generate` |

## 8. What this feature intentionally does **not** do (MVP)

- No login / multi-user.
- No external wine DB integration.
- No fuzzy search.
- No export/import/backup UX.
- No direct Wine edit/delete UI.
- One photo per record.
- No Docker, no containerization, no deployment config.
- No Playwright / integration tests.
