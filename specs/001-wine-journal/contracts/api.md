# API Contract Summary: Wine Journal

**Base URL**: same-origin; all endpoints are Next.js route handlers under `/api`.
**Auth**: none in v1 (single implicit user).
**Content type**: `application/json` unless noted.
**Error shape** (all 4xx/5xx):

```json
{ "error": { "code": "ERR_CODE", "message": "human-readable", "fields": { "name": "required" } } }
```

---

## Endpoints

### `GET /api/wines`

List or search wines. Returns wines grouped by `normalizedName` when `q` is provided,
otherwise a flat list ordered by most-recent activity.

**Query params**:
- `q` (string, optional) — partial-match search (FR-005, FR-006).
- `limit` (int, default 50, max 200).

**Response 200**:
```json
{
  "groups": [
    {
      "normalizedName": "chateau margaux",
      "displayName": "Chateau Margaux",
      "wines": [
        { "id": "…", "vintage": 2018, "recordCount": 2, "coverPhotoUrl": "https://…", "latestRating": 4 },
        { "id": "…", "vintage": 2019, "recordCount": 1, "coverPhotoUrl": "https://…", "latestRating": 5 }
      ]
    }
  ],
  "total": 2
}
```

When `q` is omitted, `groups` is still the envelope, but each wine is its own
single-element group. Frontend can uniformly render both.

Maps to: US3 acceptance scenarios 1 & 3.

---

### `POST /api/wines`

Create the first record for a brand-new wine. Server determines whether a wine with the
same `(normalizedName, vintage)` already exists; if so, the response is a 409 with the
existing wine id so the client can fall through to `POST /api/wines/{id}/records`.

**Request**:
```json
{
  "name": "Chateau Margaux",
  "vintage": 2018,
  "record": {
    "tastingDate": "2026-04-15",
    "price": 950.00,
    "purchasePlace": "Vivino",
    "rating": 5,
    "notes": "…",
    "photoKey": "photos/9e…/original.jpg"
  }
}
```

**Response 201**:
```json
{ "wine": { "id": "…", "displayName": "Chateau Margaux", "vintage": 2018 },
  "record": { "id": "…", "tastingDate": "2026-04-15", "price": "950.00", "rating": 5 } }
```

**Response 409 (wine already exists)**:
```json
{ "error": { "code": "WINE_EXISTS", "message": "A wine with this name and vintage already exists.",
             "existingWineId": "…" } }
```

**Response 422**:
```json
{ "error": { "code": "VALIDATION", "message": "Invalid input", "fields": { "name": "required", "price": "must be > 0" } } }
```

Maps to: US1 acceptance scenarios 1 & 2, FR-002, FR-017.

---

### `GET /api/wines/{id}`

Fetch a wine with all its records, the price-trend series, and the vintage-compare
projection for wines sharing the same `normalizedName`.

**Response 200**:
```json
{
  "wine": { "id": "…", "displayName": "Chateau Margaux", "vintage": 2018, "coverPhotoUrl": "https://…" },
  "records": [
    { "id": "…", "tastingDate": "2026-04-15", "price": "950.00", "purchasePlace": "Vivino",
      "rating": 5, "notes": "…", "photoUrl": "https://…" }
  ],
  "priceTrend": [ { "date": "2026-04-15", "price": "950.00" } ],
  "vintages": [
    { "wineId": "…", "vintage": 2018, "avgRating": 5, "minPrice": "950.00", "maxPrice": "950.00", "recordCount": 1 },
    { "wineId": "…", "vintage": 2019, "avgRating": 4.5, "minPrice": "820.00", "maxPrice": "900.00", "recordCount": 2 }
  ]
}
```

Maps to: FR-010, FR-011, FR-012. Empty `records` returns 404 (a wine with zero records
shouldn't exist — FR-023 invariant).

---

### `POST /api/wines/{id}/records`

Attach a new record to an existing wine. Does not take `name`/`vintage` (those come from
the wine).

**Request**:
```json
{
  "tastingDate": "2026-04-18",
  "price": 940.00,
  "purchasePlace": "Local shop",
  "rating": 4,
  "notes": "…",
  "photoKey": "photos/a1…/original.jpg"
}
```

**Response 201**: the new record object.

Maps to: US2 acceptance scenario 2; FR-004, FR-008.

---

### `PATCH /api/records/{id}`

Edit any fields of a record. Special cases:
- If `name` or `vintage` is included, the server re-keys and may move the record to a
  different wine (research.md §R3). Response includes the resulting `wineId`.

**Request**: partial subset of the record shape, plus optional `name`/`vintage` for
merge-on-edit.

**Response 200**: the updated record + `wineId`.

Maps to: FR-021, Edge Cases (merge-on-edit).

---

### `DELETE /api/records/{id}`

Delete a record. Server checks if this was the wine's last record and, if so, deletes
the wine too (FR-023). Response indicates whether the wine was also removed.

**Response 200**:
```json
{ "recordId": "…", "wineDeleted": true, "wineId": "…" }
```

Maps to: FR-022, FR-023.

---

### `POST /api/photos`

Upload a photo directly as `multipart/form-data`. The server writes it to
`./data/photos/<key>` and returns the key. HEIC inputs are converted to JPEG server-side
via `sharp`; a 400×400 thumbnail is generated next to the original.

**Request**: `multipart/form-data` with a single `file` field.

**Response 201**:
```json
{ "photoKey": "ab12cd34.jpg" }
```

**Response 413** when size > 10 MB.
**Response 415** when content type not in {`image/jpeg`, `image/png`, `image/webp`, `image/heic`}.

Maps to: FR-003.

---

### `GET /api/photos/{key}`

Stream a stored photo back to the browser. The route resolves `./data/photos/{key}` and
responds with the appropriate `Content-Type`. Requests with a path-traversal attempt or
an unknown key return 404.

**Response 200**: raw image bytes.
**Response 404**: unknown key.

(Thumbnails are served from the same route using the `.thumb.jpg` suffix, e.g.
`GET /api/photos/ab12cd34.thumb.jpg`.)

---

## Error code inventory

| Code           | HTTP | When                                                   |
|----------------|------|--------------------------------------------------------|
| `VALIDATION`   | 422  | Zod schema rejection.                                  |
| `NOT_FOUND`    | 404  | Wine/record id doesn't exist.                          |
| `WINE_EXISTS`  | 409  | POST /api/wines would duplicate identity key.          |
| `PHOTO_TOO_LARGE` | 413 | Photo size > 10 MB.                                   |
| `PHOTO_UNSUPPORTED_TYPE` | 415 | Photo content-type not allowed.                 |
| `PHOTO_PROCESSING_FAILED` | 422 | sharp decoder threw (corrupt image, missing libheif for HEIC, thumbnail generation failure). Client-side cause → treat as invalid payload, not a server bug. |
| `INTERNAL`     | 500  | Unhandled.                                             |

Contract tests in `tests/contract/` assert every 2xx shape and every documented error
code is reachable.
