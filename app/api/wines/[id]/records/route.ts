import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/db";
import { errorResponse, fromZodError } from "@/lib/errors";
import { deletePhoto } from "@/lib/photos";
import { CreateRecordSchema } from "@/lib/schemas";

/**
 * POST /api/wines/[id]/records
 *
 * Attaches a new Record to an existing Wine (US2). Name/vintage
 * come from the Wine row, not the body.
 *
 * Photo cleanup policy (identical to POST /api/wines, T021):
 *   422 VALIDATION     → keep photo (retry-able).
 *   404 NOT_FOUND      → delete photo (wine doesn't exist — retry
 *                        of the same POST can't recover).
 *   500 INTERNAL       → delete photo.
 *   201 success        → keep photo (owned by the new Record).
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("VALIDATION", "Request body must be JSON");
  }

  let input: ReturnType<typeof CreateRecordSchema.parse>;
  try {
    input = CreateRecordSchema.parse(body);
  } catch (err) {
    if (err instanceof ZodError) {
      return fromZodError(err);
    }
    return errorResponse("INTERNAL", "Failed to parse request");
  }

  let photoToCleanup: string | undefined = input.photoKey ?? undefined;

  try {
    const wine = await prisma.wine.findUnique({ where: { id }, select: { id: true } });
    if (!wine) {
      return errorResponse("NOT_FOUND", "Wine not found");
    }

    const record = await prisma.record.create({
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

    photoToCleanup = undefined; // committed — photoKey now owned by the record
    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("POST /api/wines/[id]/records failed", err);
    return errorResponse("INTERNAL", "Failed to create record");
  } finally {
    if (photoToCleanup) {
      await deletePhoto(photoToCleanup).catch(() => {
        /* best-effort sweep; the failing response is already the real signal */
      });
    }
  }
}
