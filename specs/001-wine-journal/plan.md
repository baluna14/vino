# Implementation Plan: Wine Journal

**Branch**: `001-wine-journal` | **Date**: 2026-04-20 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-wine-journal/spec.md`

## Summary

Single-user, local-first web app for journaling wines: users record each purchase/tasting (photo, name, vintage, price, place, date, 1–5 rating, tasting notes), view a timeline + price-trend per wine, search/group existing wines to attach new records, and compare vintages. Identity of a wine is `(normalized_name, vintage)` — the same normalization used for search — so typos in casing/spacing/accents do not fragment history. Records are editable/deletable; deleting the last record of a wine auto-removes the wine.

**Technical approach (MVP)**: Next.js (App Router) serving both UI and route-handler APIs, **SQLite** (file on disk) via Prisma, photos stored on the **local filesystem** and served by a Next.js route. No Docker, no containers, no object storage, no deployment pipeline — `pnpm dev` is the entire bring-up. **Logic lives in the route handlers themselves**; no service/repository layer. The only shared modules are a Prisma client singleton, a tiny normalize helper, Zod schemas, and a photo save/read helper. Minimal unit tests with Vitest cover the parts most likely to break silently (name normalization, cascade/merge rules, Zod schemas).

## Technical Context

**Language/Version**: TypeScript 5.4+, Node.js 20 LTS
**Primary Dependencies**: Next.js 15 (App Router), React 19, Prisma 5 (ORM, SQLite driver), Zod (validation), Tailwind CSS, Recharts (price trend graph), `sharp` (thumbnail + HEIC→JPEG conversion)
**Storage**:
- **Data**: SQLite file at `./data/wine-journal.db` (gitignored). Accessed via Prisma.
- **Photos**: local filesystem at `./data/photos/` (gitignored). Served via a Next.js route that streams file bytes.
**Testing**: Vitest for minimal unit tests only (normalization, cascade/merge rules, Zod schemas). No Playwright, no integration-container tests in MVP.
**Target Platform**: Local browser (Chrome/Safari/Firefox). Server runs on the developer's machine via `pnpm dev` or `pnpm start`.
**Project Type**: Web application (single Next.js project; API route handlers co-located with UI)
**Performance Goals**: Not a focus. Expected scale is personal use (hundreds of wines).
**Constraints**:
- Single implicit user; no auth.
- Photos ≤ 10 MB; accepted: JPEG, PNG, WebP, HEIC (HEIC converted to JPEG on save via `sharp`).
- Writes to DB and photo filesystem happen in the same request handler; if the DB write fails after a photo is saved, the handler deletes the orphan file before returning.
- Local only. No deployment, no Docker, no production config.
**Scale/Scope**:
- Personal library, realistically ≤ a few thousand wines. SQLite handles this trivially.
- 24 functional requirements, 4 user stories (2× P1, 1× P2, 1× P3).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Derived from `.specify/memory/constitution.md` v1.0.0:

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Specification-First | PASS | `spec.md` exists, ran through `/speckit-specify` and `/speckit-clarify`. |
| II. Independently Testable User Stories | PASS | US1–US4 each have Independent Test and Acceptance Scenarios. |
| III. Clarify Before You Commit | PASS | 4 clarifications resolved; no `[NEEDS CLARIFICATION]` markers remain. |
| IV. Plan Gates Are Non-Negotiable | PASS | Initial + post-design gate evaluated. No violations → Complexity Tracking empty. |
| V. Traceable, Atomic Changes | PASS | Work will be driven by `tasks.md` and committed per task. |

**Initial gate: PASS.** Proceed to Phase 0.

## Project Structure

### Documentation (this feature)

```text
specs/001-wine-journal/
├── plan.md              # This file
├── spec.md              # Feature specification
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── api.md           # REST contract summary
│   └── openapi.yaml     # OpenAPI 3.1 spec
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
app/                              # Next.js App Router (UI + API in one tree)
├── page.tsx                      # Wine list (home) — US1, US3. Queries Prisma directly (server component).
├── new/page.tsx                  # New wine/record form — US1
├── wines/[id]/page.tsx           # Wine detail: timeline, price trend, vintage compare — US2, US4. Queries Prisma directly.
├── records/[id]/edit/page.tsx    # Edit record — FR-021
└── api/
    ├── wines/route.ts            # GET (search/list), POST (create first record)
    ├── wines/[id]/route.ts       # GET wine + records
    ├── wines/[id]/records/route.ts   # POST new record on existing wine
    ├── records/[id]/route.ts     # PATCH (incl. merge-on-edit), DELETE (incl. cascade)
    └── photos/
        ├── route.ts              # POST upload (multipart)
        └── [key]/route.ts        # GET (stream file bytes)

lib/                              # Only the small shared helpers. No service/repository layer.
├── db.ts                         # Prisma client singleton
├── normalize.ts                  # name normalization (lowercase/trim/strip diacritics/collapse ws)
├── schemas.ts                    # Zod request schemas
└── photos.ts                     # save/read/delete files under ./data/photos/ + sharp thumbnail

components/                       # UI components (WineCard, Timeline, PriceTrendChart, SearchBar, VintageCompareTable)

prisma/
├── schema.prisma                 # SQLite datasource
└── migrations/

data/                             # gitignored
├── wine-journal.db
└── photos/

tests/
└── unit/                         # minimal Vitest suite
    ├── normalize.test.ts
    ├── records-cascade.test.ts   # calls the DELETE/PATCH handlers directly against a temp SQLite file
    └── schemas.test.ts
```

**Structure Decision**: Logic lives inside the route handlers. There is no
`lib/wines.ts` or `lib/records.ts` wrapping Prisma — the handlers call Prisma directly
and inline the cascade/merge transaction where it's needed (only in `records/[id]/route.ts`).
Server components that read data (list and detail pages) also query Prisma directly
rather than going through the JSON API, skipping one serialization hop.

The only helpers that remain in `lib/` are (a) things used by more than one handler
(`db.ts`, `normalize.ts`, `photos.ts`) or (b) schemas that naturally want a single
definition (`schemas.ts`). If a piece of logic ends up duplicated across two handlers,
we'll extract it then — not preemptively.

## Complexity Tracking

> No constitutional violations.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| *(none)*  | —          | —                                   |

---

## Post-Design Constitution Re-Check

Re-evaluated after Phase 1 artifacts (`research.md`, `data-model.md`, `contracts/`, `quickstart.md`) were produced:

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Specification-First | PASS | Design derives from spec; no new requirements introduced. |
| II. Independently Testable User Stories | PASS | API endpoints + pages map cleanly to each story's Independent Test. |
| III. Clarify Before You Commit | PASS | No new ambiguities surfaced during design. |
| IV. Plan Gates Are Non-Negotiable | PASS | No violations; Complexity Tracking empty. |
| V. Traceable, Atomic Changes | PASS | Artifacts ready to be chunked into `tasks.md`. |

**Post-design gate: PASS.** Ready for `/speckit-tasks`.
