# Phase 0 Research: Wine Journal (MVP)

**Feature**: Wine Journal (`001-wine-journal`)
**Date**: 2026-04-20

Phase 0 decisions, revised for the local-only MVP stack (Next.js + SQLite + local FS, no
Docker, minimal tests).

---

## R1. Name normalization for identity and search

**Decision**: Compute a `normalizedName` in application code on every write
(`name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim()`)
and persist it as a column. Identity = UNIQUE `(normalizedName, vintage)`.

For search, use SQL `LIKE '%q%'` against the same pre-normalized column, after applying
the same normalization to the query string. Group rows by `normalizedName` in the
handler.

**Rationale**:
- SQLite doesn't ship `unaccent` / `pg_trgm`. Doing normalization in JS is trivial, keeps
  the schema portable, and is more than fast enough at personal scale (hundreds of rows).
- `LIKE` with a pre-normalized column beats any fancier approach for the volumes expected
  here; if we ever outgrow it we can drop in FTS5 without changing the data shape.

**Alternatives considered**:
- SQLite FTS5 virtual table — unnecessary complexity for MVP; adds a second store to keep
  in sync.
- Keeping normalization DB-side via a generated column — SQLite supports generated columns
  but can't express Unicode diacritic stripping; easier to do in JS.

---

## R2. Photo upload & storage

**Decision**: Multipart upload (`POST /api/photos`) → server writes bytes to
`./data/photos/<uuid>.<ext>` using `fs.writeFile`, then returns `{ photoKey: "<uuid>.<ext>" }`.
A `GET /api/photos/[key]` route streams the file back with appropriate `Content-Type`.
HEIC uploads are converted to JPEG via `sharp` at save time. A 400×400 thumbnail is
generated next to each original (`<uuid>.thumb.jpg`).

**Rationale**:
- Local FS is the simplest possible thing that works: no credentials, no buckets, no
  pre-signed URLs.
- The Next.js streaming route lets the browser cache the files normally.
- If the DB write fails after the photo is saved, the handler `unlink`s the orphan before
  returning — one-step cleanup, no sweeper job.

**Alternatives considered**:
- Storing photos as base64 in SQLite — bloats the DB and blocks mmap.
- Pre-signed / direct-to-store flow — no store to sign for.
- Next.js `/public` directory — writes to `/public` don't hot-reload cleanly and pollute
  the build output; `./data/` stays out of the build.

---

## R3. Cascade rules (record delete → wine delete; edit → wine merge)

**Decision**: Inline the logic inside `app/api/records/[id]/route.ts` using Prisma's
interactive transaction. No service layer.

- **DELETE handler**: inside `prisma.$transaction`, delete the record, then delete the
  wine if its `_count.records === 0`.
- **PATCH handler**: if the body contains `name` or `vintage`, recompute
  `(normalizedName, vintage)`, upsert the target wine, reassign `wineId` on the record,
  then delete the original wine if now empty. Otherwise, straight `prisma.record.update`.

**Rationale**: This is the one place that benefits from a helper — but it's also the
only place that needs it. Keeping it in the route handler avoids an abstraction that
exists to serve exactly one caller. Unit tests import the handler module and invoke it
with a `Request` against a temp SQLite file.

**Alternatives considered**:
- Rely on Prisma `onDelete: Cascade` only — that's the wine→records direction, not what
  we need ("last record gone → delete the parent").
- SQL triggers — hide behavior from tests; not worth it.
- Extract into `lib/records.ts` — we'd wrap Prisma for one caller. Pure ceremony at MVP
  scale.

---

## R4. Price-trend chart & vintage-compare rendering

**Decision**: Recharts `LineChart` for the trend; HTML table for vintage compare.
When a wine has fewer than 2 records, render the "데이터 부족" message and skip the chart.

**Rationale**: Unchanged from original plan — charting library choice doesn't depend on
backend infra.

---

## R5. Vintage-compare entry point

**Decision**: Exposed from both (a) the wine detail page when other vintages of the same
normalized name exist, and (b) the search-result group header. Both route to
`/wines/compare?name=<normalized>`.

**Rationale**: Unchanged. Two entry points are cheap and match how users arrive.

---

## R6. Local dev & running the app

**Decision**: Plain `pnpm dev` (or `npm run dev`). No Docker, no Compose, no external
services. First boot runs `prisma migrate deploy` and creates `./data/wine-journal.db`
and `./data/photos/` if missing. `.env.local` holds `DATABASE_URL="file:./data/wine-journal.db"`
and nothing else required.

**Rationale**: MVP scope is "runnable locally only". SQLite + FS means zero setup.

---

## R7. Testing scope (deliberately minimal)

**Decision**: Vitest only, covering:
- `lib/normalize.ts` — the identity-rule contract (case, whitespace, accents).
- `app/api/records/[id]/route.ts` — cascade delete and merge-on-edit. Tests import the
  handler module and call it with a fabricated `Request` against a temp SQLite file
  (pointing `DATABASE_URL` at a `tmpdir` path before Prisma is imported).
- `lib/schemas.ts` — Zod rejects negative price, out-of-range rating, missing name.

**Out of scope for MVP**: Playwright E2E, integration tests with testcontainers, contract
tests against OpenAPI. The OpenAPI document remains as reference documentation.

**Rationale**: The three unit targets cover the rules most likely to break silently or
regress (identity, cascade, validation). Visual flows are cheap to test manually at this
scale; paying the Playwright setup cost now would slow down MVP iteration more than it
would save.

---

## Summary

All design decisions resolved for the MVP scope. No unresolved items. Proceeding to
Phase 1.
