import { describe, expect, it } from "vitest";
import {
  CreateRecordSchema,
  CreateWineWithRecordSchema,
  UpdateRecordSchema,
  WineSearchQuerySchema,
} from "@/lib/schemas";

describe("CreateWineWithRecordSchema", () => {
  const valid = {
    name: "Chateau Margaux",
    vintage: 2018,
    price: 950,
    rating: 5,
  };

  it("accepts a minimal valid payload (name + price only)", () => {
    const r = CreateWineWithRecordSchema.safeParse({
      name: "Cheap Table Wine",
      price: 9.99,
    });
    expect(r.success).toBe(true);
  });

  it("accepts a fully-populated payload", () => {
    const r = CreateWineWithRecordSchema.safeParse({
      ...valid,
      tastingDate: "2026-04-20T10:00:00Z",
      tastingNote: "Silky tannins.",
      purchaseLocation: "Vivino",
      photoKey: "ab12cd34.jpg",
    });
    expect(r.success).toBe(true);
  });

  it("rejects missing name", () => {
    const r = CreateWineWithRecordSchema.safeParse({ price: 10 });
    expect(r.success).toBe(false);
  });

  it("rejects blank/whitespace-only name", () => {
    expect(CreateWineWithRecordSchema.safeParse({ name: "", price: 10 }).success).toBe(false);
    expect(CreateWineWithRecordSchema.safeParse({ name: "   ", price: 10 }).success).toBe(false);
  });

  it("trims name whitespace on parse", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "  Merlot  ", price: 10 });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.name).toBe("Merlot");
  });

  it("rejects missing price", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "Merlot" });
    expect(r.success).toBe(false);
  });

  it("rejects zero price", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "Merlot", price: 0 });
    expect(r.success).toBe(false);
  });

  it("rejects negative price", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "Merlot", price: -1 });
    expect(r.success).toBe(false);
  });

  it("rejects rating 0", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, rating: 0 });
    expect(r.success).toBe(false);
  });

  it("rejects rating 6", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, rating: 6 });
    expect(r.success).toBe(false);
  });

  it("rejects non-integer rating", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, rating: 3.5 });
    expect(r.success).toBe(false);
  });

  it("accepts null rating", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, rating: null });
    expect(r.success).toBe(true);
  });

  it("accepts null on clearable free-text fields (tastingNote, purchaseLocation, photoKey)", () => {
    const r = CreateWineWithRecordSchema.safeParse({
      name: "X",
      price: 10,
      tastingNote: null,
      purchaseLocation: null,
      photoKey: null,
    });
    expect(r.success).toBe(true);
  });

  it("rejects non-integer vintage", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, vintage: 2018.5 });
    expect(r.success).toBe(false);
  });

  it("accepts null vintage (non-vintage bottles)", () => {
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, vintage: null });
    expect(r.success).toBe(true);
  });

  it("accepts far-future vintage (spec: warn but save)", () => {
    // Spec Edge Cases: future years are warned in UI, not blocked in schema.
    const r = CreateWineWithRecordSchema.safeParse({ name: "X", price: 10, vintage: 2099 });
    expect(r.success).toBe(true);
  });
});

describe("CreateRecordSchema", () => {
  it("accepts a minimal payload (price only)", () => {
    expect(CreateRecordSchema.safeParse({ price: 10 }).success).toBe(true);
  });

  it("rejects missing price", () => {
    expect(CreateRecordSchema.safeParse({}).success).toBe(false);
  });

  it("does not accept name (that field lives on Wine, not a follow-on Record)", () => {
    const r = CreateRecordSchema.safeParse({ price: 10, name: "should be ignored" });
    // Zod default is strip-unknown, so this still succeeds but the name
    // is discarded — the test asserts the output shape.
    expect(r.success).toBe(true);
    if (r.success) expect("name" in r.data).toBe(false);
  });
});

describe("UpdateRecordSchema", () => {
  it("accepts a single-field update", () => {
    expect(UpdateRecordSchema.safeParse({ rating: 4 }).success).toBe(true);
  });

  it("accepts a name/vintage re-key (merge-on-edit)", () => {
    const r = UpdateRecordSchema.safeParse({ name: "Chateau Latour", vintage: 2015 });
    expect(r.success).toBe(true);
  });

  it("rejects an empty body (must have at least one field)", () => {
    const r = UpdateRecordSchema.safeParse({});
    expect(r.success).toBe(false);
  });

  it("still enforces per-field rules on PATCH", () => {
    expect(UpdateRecordSchema.safeParse({ price: -1 }).success).toBe(false);
    expect(UpdateRecordSchema.safeParse({ rating: 6 }).success).toBe(false);
    expect(UpdateRecordSchema.safeParse({ name: "   " }).success).toBe(false);
  });
});

describe("WineSearchQuerySchema", () => {
  it("accepts an empty body (returns full list)", () => {
    expect(WineSearchQuerySchema.safeParse({}).success).toBe(true);
  });

  it("accepts an empty-string query (treated as no filter by handler)", () => {
    expect(WineSearchQuerySchema.safeParse({ q: "" }).success).toBe(true);
  });

  it("accepts a substring query", () => {
    expect(WineSearchQuerySchema.safeParse({ q: "chateau" }).success).toBe(true);
  });
});
