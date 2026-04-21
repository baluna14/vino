---

description: "Task list for Wine Journal MVP"
---

# Tasks: Wine Journal

**Input**: Design documents in `specs/001-wine-journal/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

**Tests**: Only the minimal Vitest unit tests called out in research.md §R7 (normalize,
cascade/merge on records route, Zod schemas). No Playwright, no integration suites.

**Organization**: Tasks are grouped by user story to enable independent implementation
and testing.

## Path Conventions

Single Next.js project at repo root — App Router in `app/`, shared helpers in `lib/`,
UI components in `components/`, Prisma files in `prisma/`, runtime data (gitignored) in
`data/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bootstrap the Next.js app, Prisma + SQLite, tooling.

- [ ] T001 Initialize Next.js 15 TypeScript project (App Router, no `src/` dir, Tailwind) in repo root
- [ ] T002 Install runtime dependencies (prisma, @prisma/client, zod, sharp, recharts, tailwindcss) and dev deps (vitest, @types/node) via pnpm — update `package.json`
- [ ] T003 [P] Configure ESLint + Prettier defaults in `eslint.config.mjs` and `.prettierrc`
- [ ] T004 [P] Add `data/` and `.env.local` to `.gitignore`; create `.env.example` with `DATABASE_URL="file:./data/wine-journal.db"`
- [ ] T005 [P] Configure Vitest in `vitest.config.ts` with a `tests/unit` project and a `setup.ts` that points `DATABASE_URL` at a temp file before importing Prisma
- [ ] T006 Add npm scripts in `package.json`: `dev`, `build`, `start`, `test` (vitest), `db:migrate` (prisma migrate dev), `db:deploy` (prisma migrate deploy), `db:studio`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema, shared helpers, and base layout. Everything below is imported by
every user-story phase.

**⚠️ CRITICAL**: No user story work begins until this phase is complete.

- [ ] T007 Create `prisma/schema.prisma` with SQLite datasource and `Wine` + `Record` models exactly as documented in `specs/001-wine-journal/data-model.md`
- [ ] T008 Run `pnpm prisma migrate dev --name init` to generate the initial migration under `prisma/migrations/`
- [ ] T009 Add a manual follow-up migration under `prisma/migrations/<timestamp>_record_checks/migration.sql` that enforces `price > 0` and `rating BETWEEN 1 AND 5` on `records` via native SQLite `CHECK` constraints. Because SQLite cannot add CHECK via `ALTER TABLE`, the migration rebuilds the table: `CREATE TABLE records_new (... CHECK ...)`, `INSERT INTO records_new SELECT * FROM records`, `DROP TABLE records`, `ALTER TABLE records_new RENAME TO records`, then recreate the `(wineId, tastingDate DESC)` index. Done now while the table is empty (near-zero cost) instead of the original trigger approach — native CHECK is shorter, standard SQL, and consolidates the invariant into the schema. Updated from "trigger" to "CHECK" in this session.
- [ ] T010 [P] Create Prisma client singleton in `lib/db.ts` (guard against hot-reload duplicate clients in dev)
- [ ] T011 [P] Implement name normalization in `lib/normalize.ts`: `lowercase → NFD + strip diacritics → collapse runs of whitespace → trim`. Export `normalizeName(input: string): string`
- [ ] T012 [P] Define Zod request schemas in `lib/schemas.ts`: `RecordInputSchema`, `RecordPatchSchema`, `CreateWineRequestSchema`. Enforce `price > 0`, `rating ∈ 1..5 | null`, non-empty `name` after trim. Reference `specs/001-wine-journal/contracts/api.md`
- [ ] T013 [P] Implement photo helper in `lib/photos.ts`: `savePhoto(file: File)` (writes original + 400×400 thumbnail via `sharp`, HEIC→JPEG conversion, 10 MB limit, allowed MIME list), `readPhoto(key)`, `deletePhoto(key)`. Files land under `./data/photos/`
- [ ] T014 [P] Create root layout in `app/layout.tsx` with Tailwind base styles and a reserved header slot where `<SearchBar />` will mount in US3. Layout stays a server component; a placeholder element (comment + empty space) holds the slot — the real `<SearchBar />` lands in T023/T038. **Scope trimmed in this session**: the original wording "global `<SearchBar />` slot" was reading as "build the SearchBar", which duplicates Phase 5 (T023, T034–T038). Building only the slot here avoids the overlap and keeps the component's lifecycle inside US3's story boundary.
- [ ] T015 [P] Create shared error-response helper (small inline function in `lib/schemas.ts` or a dedicated `lib/errors.ts`) that formats `{ error: { code, message, fields? } }` per the API contract
- [x] T016 Bootstrap local data dirs on first run: `mkdir -p data/photos` — documented in README/quickstart and enforced by `lib/photos.ts` (create on first write). **No additional work needed**: directory bootstrap is handled lazily by `ensureDir()` in `lib/photos.ts` (shipped in T013), `quickstart.md` already documents the `mkdir -p data/photos` step, and README creation is deferred to T046 polish.

**Tests for Foundational**

- [x] T017 [P] Unit test `lib/normalize.ts` in `tests/unit/normalize.test.ts`: assert case-insensitive, whitespace-collapsing, accent-stripping equivalence (e.g., `"Château  Margaux"` ≡ `"chateau margaux"`). **Shipped in the same commit as T011** — the function and its identity-contract test are a pair, and keeping them in one commit preserves the TDD intent even though the test was written alongside rather than first.
- [x] T018 [P] Unit test `lib/schemas.ts` in `tests/unit/schemas.test.ts`: Zod rejects negative price, zero price, rating 0/6, missing/blank name; accepts minimal valid payload. **Shipped in the same commit as T012**, same pairing logic as T011+T017.

**Checkpoint**: Foundation ready — user story phases can now proceed.

---

## Phase 3: User Story 1 — 새 와인 기록 남기기 (Priority: P1) 🎯 MVP

**Goal**: A user can add a brand-new wine with its first record (photo optional, required
fields validated) and see it as a card on the home list.

**Independent Test**: Open `/new`, submit a form with name + price (plus optional fields
and a photo), confirm the home page shows a new card with the thumbnail and the detail
page shows all submitted fields.

### Implementation for User Story 1

- [ ] T019 [P] [US1] Implement `POST /api/photos` multipart upload in `app/api/photos/route.ts` using `lib/photos.ts`. Returns `{ photoKey }`; 413 over 10 MB; 415 on disallowed type. Per `specs/001-wine-journal/contracts/api.md`
- [ ] T020 [P] [US1] Implement `GET /api/photos/[key]/route.ts` that streams the file from `./data/photos/` with correct `Content-Type`; 404 on unknown key or path-traversal attempt
- [ ] T021 [US1] Implement `POST /api/wines` in `app/api/wines/route.ts`: validate with `CreateWineRequestSchema`, compute normalized name via `lib/normalize.ts`, check for existing `(normalizedName, vintage)` → 409 `WINE_EXISTS` with `existingWineId`, else create Wine + first Record in a single `prisma.$transaction`, set `coverPhotoKey` from the record. On DB failure after photo save, delete the orphan file via `lib/photos.ts`. Returns 201 with `{ wine, record }`
- [ ] T022 [P] [US1] Build `components/WineCard.tsx` — thumbnail (served via `/api/photos/<key>.thumb.jpg`), display name, vintage, latest rating
- [ ] T023 [P] [US1] Build `components/SearchBar.tsx` — controlled input in root layout header; submitting navigates to `/?q=<term>` (search handled by US3, but the input itself ships in Phase 3 so the header is never empty). **Scope note**: the original wording is preserved. A mid-session proposal to ship a disabled placeholder (mirroring the T014 slot-only trim) was reverted — T023 and T014 have different boundaries: T014 reserves space, T023 owns the controlled input + submit-navigation. Filtering of results on `q` still lives with T035/T038 on the server page.
- [ ] T024 [US1] Build home page `app/page.tsx` as a server component: queries Prisma directly for all wines (no `q` yet in this story), renders `<WineCard />` list or "기록이 없습니다" empty state with a link to `/new`
- [ ] T025 [US1] Build `app/new/page.tsx` as a client component: form with name, vintage, price, purchase place, tasting date, rating, notes, photo picker. On submit: (1) if a photo is chosen, POST to `/api/photos` first and capture `photoKey`; on failure, show inline error "사진 업로드 실패" while preserving other inputs. (2) POST to `/api/wines` with the form body; on 409, redirect to `/api/wines/{existingWineId}/records`-flow (handled by US2's page) so the same submission saves as a record on the existing wine; on 422, show field-level errors. (3) On 201, redirect to `/wines/{wine.id}`
- [ ] T026 [US1] Wire the home empty state and the `/new` page so FR-013 ("기록이 없습니다"), FR-002 (required-field block), FR-003 (photo-upload-failed error) all render the exact copy called out in spec Edge Cases
- [x] T027 [P] [US1] Manual smoke-test checklist (document in `specs/001-wine-journal/quickstart.md` is already there; no separate file): create wine with photo, create wine without photo, submit with blank name (blocked), submit with 0 price (blocked), upload a 15 MB file (rejected with 413). **Executed 2026-04-21**: quickstart §3 rewritten into 11 automated + 8 manual items with each tagged; all 19 pass after two fixes (photo-preview img + `noValidate` on the form to stop native HTML validation from pre-empting server-side translation). US1 end-to-end is now demonstrable in a browser from empty DB through a wine card on the home list.

**Checkpoint**: US1 fully functional — a new wine can be captured and seen.

---

## Phase 4: User Story 2 — 기존 와인에 새 기록 추가 (Priority: P1)

**Goal**: On an existing wine's detail page, the user can add a new record (different
tasting date / new price) and see the timeline + price-trend chart update.

**Independent Test**: On a wine with one record, navigate to its detail, click "기록
추가", submit a second record with a different price → detail page now shows 2 timeline
entries and a 2-point price-trend line.

### Implementation for User Story 2

- [x] T028 [US2] Implement `POST /api/wines/[id]/records` in `app/api/wines/[id]/records/route.ts`: validate with `RecordInputSchema`, look up wine (404 if missing), create Record via Prisma. On DB failure after photo save, delete the orphan file
- [x] T029 [US2] Implement `GET /api/wines/[id]` in `app/api/wines/[id]/route.ts`: returns `{ wine, records, priceTrend, vintages }` per `contracts/api.md`. Compute `priceTrend` and `vintages` (grouped by `normalizedName`) with Prisma queries in the handler — no service layer
- [x] T030 [P] [US2] Build `components/Timeline.tsx` — vertical list of records ordered newest-first with date, price, rating, notes, optional photo thumbnail
- [x] T031 [P] [US2] Build `components/PriceTrendChart.tsx` (client component) — Recharts `LineChart` with date on X, price on Y. Under 2 records → render "데이터 부족" + list fallback instead of chart
- [x] T032 [US2] Build `app/wines/[id]/page.tsx` server component: queries Prisma directly (matches plan.md structure decision — server pages query Prisma, not the JSON API) for `wine + records + priceTrend + vintages`; renders header, `<Timeline />`, `<PriceTrendChart />`, and a "기록 추가" button linking to an add-record form
- [x] T033 [US2] Add the add-record form at `app/wines/[id]/records/new/page.tsx` (client component). Same photo-first upload flow as US1; POSTs to `/api/wines/[id]/records`; on 201 redirects back to `/wines/[id]`

**Checkpoint**: US2 fully functional — history and price trend come alive with 2+ records.

---

## Phase 5: User Story 3 — 검색 & 결과 없을 때 신규 등록 (Priority: P2)

**Goal**: Search by wine name (partial, normalization-aware) from the header. Same-name
wines across vintages are grouped. "No results" state offers a direct "새 와인 등록" action.

**Independent Test**: With ≥2 wines recorded, type a common substring → both appear
grouped. Type an unknown string → "검색 결과 없음" message with a "새 와인 등록" button that
navigates to `/new` with the query pre-filled.

### Implementation for User Story 3

- [x] T034 [US3] Extend `GET /api/wines` in `app/api/wines/route.ts`: accept `?q=<term>`; normalize the term with `lib/normalize.ts`; query wines with `normalizedName LIKE '%q%'`; return `{ groups, total }` per contract. When `q` is absent, return every wine as a single-element group each
- [x] T035 [US3] Update `app/page.tsx` to read the `q` search-param, call `prisma.wine.findMany` (direct, not via the API) with the normalized pattern, render grouped results. Empty-result state shows "검색 결과 없음" + a `/new?name=<q>` link
- [x] T036 [US3] Update `app/new/page.tsx` to pre-populate the name field from `?name=` when present, so the "새 와인 등록" hand-off from search → creation is a single click
- [x] T037 [P] [US3] Add a "기존 기록 있음" visual badge to `components/WineCard.tsx` (always true in current data model — a wine only exists when it has ≥1 record — so the badge visibly reassures rather than gates). Spec FR-007. **Shipped in the same commit as T035** — WineCard's prop already existed from T022; T037 was a one-line flip at the render site.
- [x] T038 [US3] Wire `components/SearchBar.tsx` submission behavior end-to-end: Enter key submits to `/?q=<term>`; clearing the field returns to the unfiltered home state. **No additional work needed**: T023 already implements both — the `<form onSubmit>` handler does `router.push(trimmed ? /?q=<encoded> : "/")`, and a `<input type="search">` inside that form sends on Enter natively. Closure of the US3 ↔ home page wiring happens in T035 where the home page reads `searchParams.q` and filters; that part is now in place too.

**Checkpoint**: US3 fully functional — search finds, groups, and gracefully hands off to creation.

---

## Phase 6: User Story 4 — 같은 와인의 빈티지 비교 (Priority: P3)

**Goal**: When the same wine (by normalized name) exists with ≥2 different vintages,
offer a side-by-side comparison of rating, price range, and notes per vintage.

**Independent Test**: Record two vintages (e.g., 2018 and 2019) of the same wine. On
either the detail page or a search-group header, click "빈티지 비교" → comparison view
shows both vintages side by side.

### Implementation for User Story 4

- [x] T039 [US4] Add `app/wines/compare/page.tsx` server component: reads `?name=<normalized>` from the query, queries Prisma for all wines sharing the `normalizedName` plus their records aggregated per vintage, renders a comparison table (reuses `vintages` aggregation logic from T029 — inline both places; extract only if a third caller appears)
- [x] T040 [P] [US4] Build `components/VintageCompareTable.tsx`: one column per vintage with `avgRating`, `minPrice`, `maxPrice`, `recordCount`, and a sample note
- [x] T041 [US4] Add "빈티지 비교" entry points per research.md §R5: (a) link on `app/wines/[id]/page.tsx` shown only when another wine with the same `normalizedName` and different vintage exists; (b) link on each search-result group header in `app/page.tsx` when the group contains ≥2 wines with different vintages. **Closed partial**: (a) shipped in T032 (gate = `siblingCount > 0`). (b) is blocked on the T046 "UI ↔ API grouping split" decision — today the home page renders a flat card list in both search and non-search branches, so there are no group headers to hang a link on. Once T046 decides whether the home page gains visual group headers, (b) becomes a one-line addition (or is dropped with the grouping approach itself).

**Checkpoint**: US4 fully functional — vintage comparison is reachable from both entry points.

---

## Phase 7: Edit & Delete Records (cross-story, P1 requirement FR-021…FR-024)

**Purpose**: Close out the remaining P1-equivalent FRs that aren't tied to a single story.
Placing them here rather than in US1/US2 keeps those stories tightly scoped to "create"
flows, but this phase MUST ship alongside US1/US2 to meet the spec's requirement set.

- [x] T042 Implement `PATCH /api/records/[id]` and `DELETE /api/records/[id]` in `app/api/records/[id]/route.ts`. Both handlers wrap logic in `prisma.$transaction`. On DELETE: delete record, then delete the parent Wine if its `_count.records === 0` (FR-023); response `{ recordId, wineDeleted, wineId }`. On PATCH with `name` or `vintage` in body: recompute `(normalizedName, vintage)`, upsert target Wine, reassign `wineId`, delete original Wine if now empty (merge-on-edit per spec Edge Cases). Otherwise: plain `prisma.record.update`. If the PATCH body includes a new `photoKey` and the DB transaction fails, delete the newly saved photo file via `lib/photos.ts` before returning the error (orphan cleanup, same rule as T021/T028). On photo change, delete old file after successful DB write. Per research.md §R3 — inline, no service layer
- [x] T043 Build `app/records/[id]/edit/page.tsx` client component: form prefilled from `GET /api/wines/[id]` data passed via params or a fetch; PATCH on submit; delete button with a confirmation dialog that notes "이 기록이 Wine의 마지막이라면 Wine도 함께 삭제됩니다" when applicable
- [x] T044 [US2] Add an edit + delete affordance on each timeline entry in `components/Timeline.tsx` linking to `/records/[id]/edit`. **Scope trim**: edit link only. Delete stays inside T043's edit form so there's a single confirm-and-execute entry point instead of two.
- [x] T045 Unit test `app/api/records/[id]/route.ts` in `tests/unit/records-cascade.test.ts`: (a) delete non-last record → wine remains, (b) delete last record → wine removed, (c) PATCH with name change that matches another existing wine → record moves, original wine auto-deleted when empty, (d) PATCH with name change to a brand-new key → new wine created, (e) PATCH with name change that normalizes to the same key as the record's current wine (no-op merge) → record stays on the same wine, original wine is not deleted. Tests set `DATABASE_URL` to a tmpdir file and import the handler module directly. **Shipped in the same commit as T042**.

**Checkpoint**: All P1-equivalent FRs (001–024) implemented; cascade/merge verified by unit tests.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Tidy-ups that make the app pleasant to use without affecting the
acceptance set.

- [ ] T046 [P] Write a minimal `README.md` at repo root pointing to `specs/001-wine-journal/quickstart.md` for local setup. While here, reconcile two doc drifts carried over from earlier phases:
  - `specs/001-wine-journal/quickstart.md`: change `cp .env.example .env.local` → `cp .env.example .env` (Prisma CLI reads `.env` only, not `.env.local`; fixed in T008).
  - `specs/001-wine-journal/data-model.md`: replace the trigger-based SQL example (`CREATE TRIGGER records_price_positive …`) with the CHECK-constraint approach actually shipped in migration `20260421021955_add_record_checks` (FR-017/FR-018 enforced as native CHECK via table-rebuild).
  - `specs/001-wine-journal/contracts/api.md` + `contracts/openapi.yaml`: add `PHOTO_PROCESSING_FAILED` to the error-code inventory (sharp decode failure / missing libheif support / corrupt image). Introduced by `lib/photos.ts` in T013. Consider HTTP 422 (input effectively rejected) over 500 since the cause is a bad client payload, not a server bug.
  - vintage=null duplicate detection — **empirically confirmed 2026-04-21** via an ephemeral SQLite probe: two rows with `(name='x', vintage=NULL)` coexist under a compound UNIQUE index. Our production schema is therefore NOT protected at the DB layer for NV bottles. In practice we're safe because `POST /api/wines` runs a `findFirst({normalizedName, vintage})` pre-insert check at the application layer and rejects with 409 before the index would matter. If the application-layer check is ever bypassed (e.g., a future bulk-import path), NV dupes can slip in. Options at polish time: (a) document the limitation and leave enforcement at the app layer, (b) add a partial unique index `WHERE vintage IS NULL` on (normalizedName) to close the hole at the DB layer, (c) switch to a sentinel "0" vintage so NULLs don't exist. (a) is simplest and matches current behavior.
  - "빈티지 비교" button visibility gate: T032 shows the link when a sibling wine with the same normalizedName exists (total wines with that name ≥ 2). Judgment call; not in spec. Either lift the rule into the spec or drop this note.
  - UI ↔ API grouping split: T034's `GET /api/wines` always returns a grouped envelope `{groups, total}`; T024/T035's home page renders a flat card list in both the no-q and q-present branches. Spec-compliant (FR-006 satisfied by contiguous ordering + "기존 기록 있음" badge), but the two surfaces disagree on shape. Decide whether to (a) give the home page visual group headers to match the API, (b) simplify the API to a flat list since no internal caller uses it, or (c) leave as intentional.
  - `Wine.coverPhotoKey` field existence review: currently unused — T024 home card and T032 detail header both derive the thumbnail from the newest `record.photoKey`, not `coverPhotoKey`. Either activate the field (e.g., recompute on create/merge) or drop it from the schema.
  - Cross-form extraction scope — T025 (`/new`), T033 (`/wines/[id]/records/new`), and T043 (`/records/[id]/edit`) share photo-first upload, form error rendering, and a 6-field body. They diverge on name/vintage presence, duplicate handling (409 vs silent merge vs N/A), future-vintage warnings, delete affordance, and initial values. Extract **narrow utilities only**:
      * `usePhotoUpload()` hook — owns photoKey/photoStatus/photoError state and the fetch("/api/photos") call. Consumed by all three forms.
      * `translateFieldError(path, raw)` — move the common body into one `lib/form-errors.ts`; let each form extend with form-specific keys via an overlay map.
      * **Do NOT extract a shared `<RecordForm>` / `<WineForm>` component.** The mode-branching would produce a God component; per-page readability wins.
  - `schemas.ts` nullable/optional audit. Sweep every field in every schema and classify: `.optional()` alone when the key is simply absent on create; `.nullable().optional()` when the edit path must be able to send an explicit `null` to clear a previously-set value. The T012 baseline was written with only the create paths in mind — fix(c368a7b) caught three fields (tastingNote, purchaseLocation, photoKey) after T043 manual smoke-tested them. Easy to miss the same pattern on a future schema addition; one-shot audit now as documentation prevents recurrence.
  - home sort: currently `wine.createdAt DESC` (T024). Consider re-sorting by latest `record.tastingDate DESC` for better UX — puts recently-tasted wines first regardless of when the Wine row was first created. Costs one extra join/subquery; deferred to polish so MVP stays on straight `findMany`.
- [x] T047 [P] Verify copy matches SC-005 in `app/new/page.tsx`, `app/page.tsx`, and delete-confirm dialogs (exact strings: "기록이 없습니다", "검색 결과 없음", "사진 업로드 실패"). **Audit passed**: all three strings present verbatim at the expected surfaces. "기록이 없습니다" in app/page.tsx (empty home) + app/wines/[id]/page.tsx (defensive empty timeline) + components/VintageCompareTable.tsx (defensive). "검색 결과 없음" in app/page.tsx (search empty state). "사진 업로드 실패" in all three forms (create/add/edit) with consistent retry-or-skip guidance.
- [x] T048 [P] Add a favicon and `app/not-found.tsx` (generic 404) for wines/records whose IDs don't exist. **Scope trim**: 404 page added; favicon deferred — Next's built-in default favicon is fine for MVP, custom branding belongs to a real design pass, not polish.
- [ ] T049 Cross-browser sanity check: desktop Chrome + mobile Safari (iOS simulator or real device) — wine list, detail, create flows (manual; no Playwright in MVP)
- [x] T050 Run `pnpm vitest run` once more and confirm all three unit test files pass. **Four files now** (normalize, schemas, errors, records-cascade) / **55 tests** / all green under the full `pnpm check` (lint + format + typecheck + tests).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)** — no dependencies; runs first.
- **Foundational (Phase 2)** — depends on Setup; BLOCKS all user stories.
- **User Story phases (3, 4, 5, 6)** — all depend on Foundational. Within themselves:
  - US1 (P1) and US2 (P1) are independently testable but US2 needs at least one
    existing wine in practice → run US1 first if sequencing.
  - US3 (P2) depends on data existing (i.e., after US1 is usable).
  - US4 (P3) depends on US2 semantics (records per wine) and US3 semantics (grouping).
- **Edit/Delete (Phase 7)** — depends on Foundational; can start after US1 ships. Must
  complete before the feature is considered done (spec has FR-021…FR-024 as P1-equivalent).
- **Polish (Phase 8)** — depends on everything else.

### User Story Dependencies

- US1 (P1): after Foundational. Standalone.
- US2 (P1): after Foundational. Practically follows US1.
- US3 (P2): after Foundational. Becomes useful after some data exists (US1).
- US4 (P3): after Foundational. Needs US2's multi-record semantics.

### Within Each User Story

- Helpers/components marked [P] run in parallel.
- API route before the page that calls it (for US2 detail, US3 search).
- Models/tables already exist from Phase 2 — no model tasks inside story phases.

### Parallel Opportunities

- Foundational: T010–T015 all [P] — different files, no interdependencies.
- Unit tests T017–T018 [P] with the helpers that back them.
- US1: T019, T020, T022, T023, T027 all [P] — each touches a different file.
- US2: T030, T031 [P] — independent component files.
- US4: T040 [P] with the page that consumes it.
- Polish: T046, T047, T048 [P].

---

## Parallel Example: User Story 1

```bash
# After T021 (API POST /api/wines) lands, the following can run in parallel:
Task: "T019 POST /api/photos upload"
Task: "T020 GET /api/photos/[key] stream"
Task: "T022 components/WineCard.tsx"
Task: "T023 components/SearchBar.tsx"
```

---

## Implementation Strategy

### MVP First (US1 only)

1. Phase 1: Setup (T001–T006).
2. Phase 2: Foundational (T007–T018).
3. Phase 3: US1 (T019–T027).
4. **STOP & VALIDATE**: can capture a new wine + photo; home list and detail page render.
5. Decide whether to continue.

### Incremental Delivery

1. Setup + Foundational → foundation ready.
2. US1 → one wine in, card on home, detail page works (MVP).
3. US2 → add more records, timeline + price trend.
4. Phase 7 Edit/Delete → close out FR-021…FR-024.
5. US3 → search + empty-state creation hand-off.
6. US4 → vintage comparison.
7. Polish (Phase 8).

### Single-Developer Strategy

With one developer, sequence US1 → Phase 7 (edit/delete) → US2 → US3 → US4 → Polish.
Edit/delete can be promoted earlier if spec correctness matters before UX breadth.
