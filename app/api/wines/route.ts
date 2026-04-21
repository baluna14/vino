import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/db";
import { errorResponse, fromZodError } from "@/lib/errors";
import { normalizeName } from "@/lib/normalize";
import { deletePhoto } from "@/lib/photos";
import { CreateWineWithRecordSchema } from "@/lib/schemas";

/**
 * POST /api/wines
 *
 * Creates a Wine together with its first Record atomically (US1).
 * Photo policy on failure (must stay consistent with T028/T042):
 *   - 422 VALIDATION → keep the photo (user may retry with fixed fields).
 *   - 409 WINE_EXISTS → delete the orphan photo (server state; retry
 *     of the same POST won't recover, and the photo isn't referenced
 *     by any Record).
 *   - 500 INTERNAL (DB throw) → delete the orphan photo.
 *
 * See specs/001-wine-journal/contracts/api.md for the wire shape.
 */
export async function POST(req: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    // No photoKey parsed yet, nothing to clean up.
    return errorResponse("VALIDATION", "Request body must be JSON");
  }

  let input: ReturnType<typeof CreateWineWithRecordSchema.parse>;
  try {
    input = CreateWineWithRecordSchema.parse(body);
  } catch (err) {
    if (err instanceof ZodError) {
      // Retry-able: keep the photo the user already uploaded.
      return fromZodError(err);
    }
    return errorResponse("INTERNAL", "Failed to parse request");
  }

  let photoToCleanup: string | undefined = input.photoKey;

  try {
    const normalized = normalizeName(input.name);
    const vintage = input.vintage ?? null;

    // Using findFirst instead of findUnique on the compound key:
    // Prisma 5's generated `WineNormalizedNameVintageCompoundUniqueInput`
    // types `vintage` as non-null, so findUnique can't target
    // `vintage = null` (non-vintage bottles). The @@unique index still
    // enforces at-most-one-row, so this is exactly equivalent.
    const existing = await prisma.wine.findFirst({
      where: { normalizedName: normalized, vintage },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        {
          error: {
            code: "WINE_EXISTS",
            message: "A wine with this name and vintage already exists.",
            existingWineId: existing.id,
          },
        },
        { status: 409 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const wine = await tx.wine.create({
        data: {
          displayName: input.name,
          normalizedName: normalized,
          vintage,
          coverPhotoKey: input.photoKey ?? null,
        },
      });
      const record = await tx.record.create({
        data: {
          wineId: wine.id,
          price: input.price,
          tastingDate: input.tastingDate ? new Date(input.tastingDate) : new Date(),
          rating: input.rating ?? null,
          purchasePlace: input.purchaseLocation ?? null,
          notes: input.tastingNote ?? null,
          photoKey: input.photoKey ?? null,
        },
      });
      return { wine, record };
    });

    photoToCleanup = undefined; // committed — the photoKey now has an owner
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("POST /api/wines failed", err);
    return errorResponse("INTERNAL", "Failed to create wine");
  } finally {
    if (photoToCleanup) {
      await deletePhoto(photoToCleanup).catch(() => {
        /* best-effort sweep; the failing response is already the real signal */
      });
    }
  }
}
