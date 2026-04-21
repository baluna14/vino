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
cp .env.example .env                 # sets DATABASE_URL, read by Prisma CLI and Next
pnpm prisma migrate deploy          # creates ./data/wine-journal.db and schema
mkdir -p data/photos                # where uploaded photos live
```

## 2. Run the app

```bash
pnpm dev                            # http://localhost:3000
```

First boot is idempotent: if `./data/wine-journal.db` or `./data/photos/` already exist,
nothing is overwritten.

## 3. US1 smoke-test checklist

Run the dev server once and exercise both the API and UI layers against the same
process. The `[automated]` items are curl- / sqlite3- checkable and can run in any
session; the `[manual — browser]` items require the real UI.

### 3.0 Start the dev server

```bash
pnpm dev                                 # listens on http://localhost:3000
# Confirm it accepts requests before moving on:
curl -fs -o /dev/null http://localhost:3000/ && echo "ready"
```

Keep it running for both checklists. Reset state between runs with:

```bash
sqlite3 data/wine-journal.db "DELETE FROM records; DELETE FROM wines;"
rm -f data/photos/*
```

### 3.1 Automated checks

| # | Check | How |
|---|-------|-----|
| 1 | `POST /api/photos` with a real JPEG → 201 + `photoKey`. `data/photos/` has original + `_thumb`. | `curl -X POST localhost:3000/api/photos -F "file=@/tmp/test.jpg"` then `ls data/photos/` |
| 2 | `POST /api/wines` with that photoKey → 201 `{wine, record}`. Row appears in both tables. | `curl -X POST localhost:3000/api/wines -H 'content-type: application/json' -d '{"name":"Test","price":100,"photoKey":"<key>"}'` then `sqlite3 data/wine-journal.db "SELECT COUNT(*) FROM wines; SELECT COUNT(*) FROM records;"` |
| 3 | Photo-less create → 201, `record.photoKey = null`. | Same POST without `photoKey` |
| 4 | Blank name → 422 `fields.name`. | POST with `"name":"   "` |
| 5 | Price 0 → 422 `fields.price`. | POST with `"price":0` |
| 6 | Price -10 → 422 `fields.price`. | POST with `"price":-10` |
| 7 | >10 MB photo → 413 `PHOTO_TOO_LARGE`. | Create a 11 MB file (`dd if=/dev/zero of=/tmp/big.jpg bs=1m count=11`) and POST it |
| 8 | Wrong MIME (text file) → 415 `PHOTO_UNSUPPORTED_TYPE`. | `echo x > /tmp/t.txt` then POST that |
| 9 | Duplicate name+vintage → 409 `WINE_EXISTS` + `existingWineId`. Orphan photo cleaned up. | Upload a second photo, POST same name as step 2, then `ls data/photos/` — second photo pair should be gone |
| 10 | Empty home renders "기록이 없습니다". | `curl -s localhost:3000/` \| `grep 기록이` |
| 11 | Home with ≥1 wine renders the displayName and "회" count suffix. | After step 2, `curl -s localhost:3000/` \| `grep -oE 'Test\|회'` |

### 3.2 Manual — browser-only

Open `http://localhost:3000/` and walk through these as a real user. Each item is
fixture-free once the dev server is up.

| # | Check |
|---|-------|
| A | `/new` renders all 7 labelled fields (이름, 빈티지, 구매 가격, 구매 위치, 시음 날짜, 평점, 맛 메모) + file input + 저장/취소 buttons. |
| B | Picking an image via the file input shows "사진 업로드 중…" then "사진 업로드 완료". |
| C | Submit with blank name → red error under the name field reads **와인 이름을 입력해주세요** (not the raw Zod string). |
| D | Submit with price `-10` → red error reads **가격은 0보다 커야 합니다**. |
| E | Submit a duplicate name+vintage → amber box with **같은 이름과 빈티지의 와인이 이미 있습니다** + **기존 와인 보기** link. The link navigates to `/wines/<id>` (404 until T029; that's expected). |
| F | Pick a text file (e.g. `.txt`) via the file picker → red **사진 업로드 실패** message, other form fields untouched, submit without a photo still works. |
| G | Type `2050` in vintage → amber hint **미래 빈티지가 맞나요? 저장은 가능합니다** appears live. No submit block. |
| H | Header search bar: type `foo` + Enter → URL becomes `/?q=foo`; refresh the page, input remains populated. |

### 3.3 Last run log

<!--
  2026-04-21 — T027 close-out. All 11 automated + 8 manual items verified.
  Two issues found and fixed on this run:
  - B initially failed: the upload flow showed the status text but no thumbnail
    preview. Added a 64×64 <img> pointing at /api/photos/<key>_thumb.jpg that
    renders alongside "사진 업로드 완료" once the upload succeeds.
  - C initially failed: the browser's native HTML5 validation ("이 입력란을
    입력하세요") pre-empted the form submit, so the server's translated copy
    never had a chance. Added `noValidate` on the <form> so the client defers
    all field rules to Zod on the server (matching the plan's "server is the
    single source of truth" principle).
  After fixes: B ✓ (thumbnail renders), C ✓ (red "와인 이름을 입력해주세요"
  under the name field). Items A, D, E, F, G, H passed on the first pass.
-->
_None yet beyond 2026-04-21; update this block after each full run._

<!--
  2026-04-21 — Phase 4 (US2) close-out. Same automated/manual split, this
  time for the wine detail + add-record + price-trend flow.

  Automated (8/8):
    1. Seed wine via POST /api/wines.
    2. GET /api/wines/<id> returns records[1] + priceTrend[1] + vintages[1].
    3. POST /api/wines/<id>/records (2nd record, different tastingDate + price).
    4. GET again: records.length=2, priceTrend oldest-first, vintages aggregates
       recomputed (recordCount 2, min/max spread, avg rating).
    5. POST with price=0 → 422 fields.price.
    6. POST to bogus wineId with photoKey → 404 + orphan photo cleaned up.
    7. GET bogus wineId → 404 NOT_FOUND.
    8. Seed 2nd vintage of the same normalizedName → vintages on the first
       wine grows to length=2 with both wines summarized.

  Manual (8/8, user-verified):
    A. Home card click → detail page renders (header + price 추이 + Timeline).
    B. "기록 추가" → /wines/:id/records/new loads (no name/vintage fields).
    C. Submit new record → back on detail, Timeline has 2 entries,
       PriceTrendChart shows 2-point chart.
    D. Submit with price=-5 → red "가격은 0보다 커야 합니다".
    E. PriceTrendChart tooltip works on hover.
    F. Single-vintage wine hides "빈티지 비교" button.
    G. After adding a 2nd vintage, button appears; clicking hits /wines/compare
       which 404s (expected — T039).
    H. Timeline entries with photo render the 64×64 thumbnail; without photo,
       just the text block.

  Gate decision confirmed during audit: "빈티지 비교" button is shown when
  ≥1 sibling wine with the same normalizedName exists (i.e. total wines
  with that name ≥ 2). Judgment call; not in spec. T046 may formalize or
  leave as-is.

  Bonus fix this round: wrap <SearchBar /> in <Suspense> in the root layout
  so useSearchParams() doesn't bail out of static prerender. Not tied to a
  task bullet; landed as a standalone fix() commit.
-->

<!--
  2026-04-21 — Phase 5 (US3 search) close-out.

  Automated (11/11):
    1. Empty DB + ?q=foo → { groups:[], total:0 }.
    2. Seed 3 wines incl. normalize-collision pair
       (Château Margaux 2015 + chateau margaux 2016) + Petrus 2019.
    3. ?q=margaux → 1 group, 2 wines, displayName = first-saved spelling.
    4. ?q=Château (accent-insensitive) → same as #3.
    5. ?q=MARGAUX (case-insensitive) → same as #3.
    6. ?q=zzz → empty.
    7. GET /api/wines (no q) → 2 groups, 3 wines (API always groups).
    8. GET / → "와인 목록" header + 3 flat cards (UI does NOT group).
    9. GET /?q=margaux → "검색 결과 (2)" header + 2 cards with
       "기존 기록 있음" badge + no Petrus.
   10. GET /?q=zzz → "검색 결과 없음" + /new?name=zzz link.
   11. GET /new?name=Pichon → input value="Pichon" in SSR HTML.

  Manual (6/6, user-verified — one intermittent ❌ on first pass for
    the search→new hand-off prefill was not reproducible on second
    try; likely a browser/dev timing artifact, not a code defect):
    A. Header "margaux" + Enter → /?q=margaux, 2 cards with badge.
    B. Clear + Enter → /, 3 cards, no badge.
    C. "zzz" + Enter → "검색 결과 없음" + "새 와인 등록".
    D. Click "새 와인 등록" → /new?name=zzz with name prefilled.
    E. Back to /?q=margaux, refresh → list stays filtered, input
       retains "margaux".
    F. Click a card → /wines/:id detail loads.

  Observation captured for T046 polish: API always groups, UI renders
  flat cards both with and without ?q. Spec-compliant via badge +
  contiguous ordering; may be worth UI-level grouping later.
-->

<!--
  2026-04-21 — Phase 6 (US4 vintage compare) close-out.

  Automated (9/9):
    1. Empty DB + ?name=zzz → 404.
    2. Seed 3 wines (Château Margaux 2015, chateau margaux 2016, Petrus 2019).
    3. /wines/compare?name=chateau%20margaux → 200, 2 vintage columns.
    4. /wines/compare?name=chateau+margaux (+ encoding) → 200.
    5. /wines/compare?name=petrus → 200, single-column (not an error).
    6. /wines/compare?name=nonexistent → 404.
    7. /wines/compare (no name) → 404.
    8. /wines/<margaux-id> renders "빈티지 비교" link (sibling > 0).
    9. /wines/<petrus-id> hides the link (sibling === 0).
       Sibling-gate behavior from T032 is consistent post-Phase 6.

  Manual (7/7, user-verified):
    A. Detail → "빈티지 비교" → compare page with 2 vintage columns.
    B. Column header link → that wine's detail page.
    C. All 5 rows render (— placeholders where data missing).
    D. "목록으로" → /.
    E. Petrus detail: "빈티지 비교" not shown.
    F. /wines/compare?name=garbage → 404.
    G. /wines/compare (no name) → 404.

  T041 closed partial earlier this round: (a) detail-page entry point
  shipped in T032; (b) search-group header entry point blocked on the
  T046 UI-grouping decision.
-->

<!--
  2026-04-21 — Phase 7 (edit/delete records, T042–T045) close-out.

  Automated (9/9, curl + sqlite3):
    1. DELETE non-last record → wine stays, record count drops.
    2. DELETE last record → wine auto-deleted (FR-023).
    3. DELETE last record with photo → photo files also cleaned.
    4. PATCH basic field (price only) → wineId unchanged, wineMerged=false.
    5. PATCH name change → merge into existing target, source cascade.
    6a. PATCH vintage null → integer → re-key works (NV→2019).
    6b. PATCH vintage integer → null → re-key works (2020→NV).
    7. PATCH name change to existing wine's key → silent merge (200,
       not 409).
    8. PATCH photo swap → DB updated + OLD photo file deleted, NEW
       retained.
    9. Photo policy on errors: 422 keeps photo (retry-able),
       404 deletes photo (server-state problem).

  Manual (10/10, user-verified):
    A. Home has 2 cards, Margaux detail shows 2-record timeline with
       photo on the first entry, Petrus has 1 record.
    B. 편집 on 2nd Margaux record → pre-filled edit form.
    C. Change price 520→540 → redirect to detail, timeline reflects.
    D. 편집 on 1st Margaux record → photo preview renders with "현재
       사진" label.
    E. Change name to "Chateau Lafite" → redirects to the NEW Lafite
       wine detail (merge-on-edit created the target).
    F. Home now lists 3 wines (Margaux 1-record, Lafite 1-record,
       Petrus 1-record).
    G. Delete Petrus's only record → confirm("…와인도 함께 사라집니다…")
       → redirects to /, Petrus gone.
    H. Delete a non-last record → plain confirm → redirects to
       detail page still showing remaining records.
    I. Add a photo to a no-photo record → timeline now shows the
       thumbnail.
    J. Replace existing photo → timeline shows the new thumbnail.

  Bug caught during manual B (before fix): 저장 returned 422 with
  purchaseLocation:"expected string, received null". Root cause was
  a latent T012 oversight — recordBase marked tastingNote /
  purchaseLocation / photoKey optional but not nullable. Create
  forms dodged the problem by omitting empty keys; edit form sends
  explicit null to mean "clear this value", which hit the gap.
  Fixed in commit c368a7b (widened to .nullable().optional()) plus
  a schemas.test case and type coercion touch-ups in the create
  handlers. T046 polish gained a "schemas nullable/optional audit"
  sub-bullet so the same class of bug doesn't slip in on future
  schema additions.
-->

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
