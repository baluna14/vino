/**
 * Normalize a wine name for identity and search.
 *
 * Rules (all derived from spec.md FR-004, FR-006 and the 2026-04-20
 * clarification "Wine identity — name normalization"):
 *   1. Strip combining diacritics via NFD + \u0300-\u036f removal.
 *   2. Lowercase.
 *   3. Trim outer whitespace.
 *   4. Collapse runs of internal whitespace (tabs/newlines included) to
 *      a single space. Whitespace is NOT removed — "Chateau Margaux"
 *      must not collapse into "ChateauMargaux".
 *   5. Re-normalize to NFC so the stored form has a single canonical
 *      byte representation (prevents NFD-decomposed Hangul, Vietnamese,
 *      etc. from leaking into the DB as "visually identical but
 *      byte-different" keys). NFC is the W3C-recommended on-the-wire
 *      form.
 *
 * Intentionally NOT handled here (out of spec scope):
 *   - Punctuation (apostrophes, hyphens, dots). "d'Yquem" stays with
 *     the apostrophe; "Cotes-du-Rhone" keeps its hyphens.
 *   - Fuzzy / typo-tolerant matching.
 *
 * This function is the ground truth for Wine identity and search
 * grouping. Its behavior cannot change without a data migration, so
 * expansions must go through /speckit-clarify first.
 */
export function normalizeName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFC");
}
