import { z } from "zod";

/**
 * Zod request schemas for the Wine Journal API.
 *
 * Field constraints trace back to spec FRs:
 *   FR-002: name required, price required.
 *   FR-017: price > 0.
 *   FR-018: rating ∈ {1..5} when present.
 *   spec Assumptions: tastingDate defaults to save time (handler fills).
 *   Clarifications (2026-04-20): single photo per record.
 *
 * Max lengths on free-text fields are sanity caps, not spec rules.
 * DB CHECK constraints double-enforce price/rating server-side.
 */

// Shared Record body — the fields that appear on both create and
// existing-wine record endpoints.
// Nullable on the free-text / optional fields so the edit form
// (T043) can send `null` to mean "clear this previously-set value".
// Create forms (T025/T033) simply omit the key when empty — both
// shapes parse cleanly.
const recordBase = z.object({
  price: z.number().positive(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  tastingDate: z.string().datetime().optional(),
  tastingNote: z.string().max(5000).nullable().optional(),
  purchaseLocation: z.string().max(255).nullable().optional(),
  photoKey: z.string().nullable().optional(),
});

// POST /api/wines — creates a Wine and its first Record atomically (US1).
export const CreateWineWithRecordSchema = recordBase.extend({
  name: z.string().trim().min(1).max(255),
  vintage: z.number().int().min(1800).nullable().optional(),
});

// POST /api/wines/[id]/records — adds a Record to an existing Wine (US2).
// Name/vintage come from the wine, not the body.
export const CreateRecordSchema = recordBase;

// PATCH /api/records/[id] — edit any subset of Record fields, plus
// optional name/vintage for merge-on-edit (spec Edge Cases, FR-024).
// At least one field must be provided.
export const UpdateRecordSchema = recordBase
  .extend({
    name: z.string().trim().min(1).max(255).optional(),
    vintage: z.number().int().min(1800).nullable().optional(),
  })
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "at least one field required",
  });

// GET /api/wines?q=... — empty or missing q returns the full list (US3).
export const WineSearchQuerySchema = z.object({
  q: z.string().optional(),
});

export type CreateWineWithRecordInput = z.infer<typeof CreateWineWithRecordSchema>;
export type CreateRecordInput = z.infer<typeof CreateRecordSchema>;
export type UpdateRecordInput = z.infer<typeof UpdateRecordSchema>;
export type WineSearchQuery = z.infer<typeof WineSearchQuerySchema>;
