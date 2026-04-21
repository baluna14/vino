import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorResponse, fromPhotoError, fromZodError } from "@/lib/errors";
import { PhotoError } from "@/lib/photos";

async function bodyOf(resp: Response) {
  return (await resp.json()) as {
    error: { code: string; message: string; fields?: Record<string, string> };
  };
}

describe("errorResponse", () => {
  it("sets HTTP status from the code mapping", async () => {
    const r = errorResponse("NOT_FOUND", "gone");
    expect(r.status).toBe(404);
    expect(await bodyOf(r)).toEqual({ error: { code: "NOT_FOUND", message: "gone" } });
  });

  it("includes fields when provided", async () => {
    const r = errorResponse("VALIDATION", "bad", { price: "must be > 0" });
    expect(r.status).toBe(422);
    const body = await bodyOf(r);
    expect(body.error.fields).toEqual({ price: "must be > 0" });
  });

  it("omits fields when not provided", async () => {
    const r = errorResponse("INTERNAL", "oops");
    const body = await bodyOf(r);
    expect("fields" in body.error).toBe(false);
  });
});

describe("fromZodError", () => {
  const schema = z.object({
    name: z.string().min(1),
    record: z.object({
      price: z.number().positive(),
      rating: z.number().int().min(1).max(5).optional(),
    }),
  });

  it("flattens nested paths with dots", async () => {
    const parsed = schema.safeParse({ name: "", record: { price: -1 } });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const r = fromZodError(parsed.error);
    expect(r.status).toBe(422);
    const body = await bodyOf(r);
    expect(body.error.code).toBe("VALIDATION");
    expect(body.error.fields).toMatchObject({
      name: expect.any(String),
      "record.price": expect.any(String),
    });
  });

  it("uses '_' as the key for root-level issues", async () => {
    // A refine on the object itself attaches the issue at path [].
    const strict = z.object({ a: z.string() }).refine(() => false, { message: "nope" });
    const parsed = strict.safeParse({ a: "x" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const body = await bodyOf(fromZodError(parsed.error));
    expect(body.error.fields).toEqual({ _: "nope" });
  });
});

describe("fromPhotoError", () => {
  it("maps PHOTO_TOO_LARGE to 413", async () => {
    const r = fromPhotoError(new PhotoError("PHOTO_TOO_LARGE", "big"));
    expect(r.status).toBe(413);
    expect((await bodyOf(r)).error.code).toBe("PHOTO_TOO_LARGE");
  });

  it("maps PHOTO_UNSUPPORTED_TYPE to 415", async () => {
    const r = fromPhotoError(new PhotoError("PHOTO_UNSUPPORTED_TYPE", "nope"));
    expect(r.status).toBe(415);
  });

  it("maps PHOTO_PROCESSING_FAILED to 422", async () => {
    const r = fromPhotoError(new PhotoError("PHOTO_PROCESSING_FAILED", "decode failed"));
    expect(r.status).toBe(422);
    expect((await bodyOf(r)).error.code).toBe("PHOTO_PROCESSING_FAILED");
  });
});
