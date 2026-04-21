import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/db";
import { errorResponse, fromZodError } from "@/lib/errors";
import { normalizeName } from "@/lib/normalize";
import { deletePhoto } from "@/lib/photos";
import { UpdateRecordSchema } from "@/lib/schemas";

/**
 * PATCH /api/records/[id]  — edit a record; may re-key into a
 * different Wine (merge-on-edit).
 * DELETE /api/records/[id] — remove a record; cascade-delete its
 * Wine if it was the last one (FR-023).
 *
 * Design & invariants (research.md §R3 + T042 design notes):
 *
 *   Re-key rules (undefined vs null matters — undefined means
 *   "key absent", null means "NV wine intended"):
 *     name absent,  vintage absent   → no re-key (plain update).
 *     name present, vintage absent   → (normalize(newName), current vintage).
 *     name absent,  vintage present  → (current normalizedName, newVintage).
 *     name present, vintage present  → (normalize(newName), newVintage).
 *
 *   Target Wine lookup: findFirst + create, not findUnique or
 *   upsert. Prisma's compound-unique type rejects vintage=null,
 *   same bite as T021. The @@unique index still enforces
 *   at-most-one-row, so findFirst is equivalent.
 *
 *   Source Wine cascade: after re-key, if the source Wine has zero
 *   records left, delete it. Same for DELETE path.
 *
 *   Photo cleanup policy (consistent with T021 / T028):
 *     422 VALIDATION → keep new photo (retry-able).
 *     404 NOT_FOUND  → delete new photo if the body carried one.
 *     500 INTERNAL   → delete new photo if the body carried one.
 *     200/success with photoKey change
 *                    → delete the OLD photo file after DB commit.
 *
 *   FS I/O is always OUTSIDE the transaction — rollback would
 *   leave the filesystem inconsistent.
 *
 *   INVARIANT: photoKey is exclusively owned by a single Record.
 *   T013 generates per-upload UUID keys and no other entity stores
 *   them. If this changes (shared cover photos, etc.), the
 *   swap-and-delete pattern becomes unsafe.
 */

export async function PATCH(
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

  let input: ReturnType<typeof UpdateRecordSchema.parse>;
  try {
    input = UpdateRecordSchema.parse(body);
  } catch (err) {
    if (err instanceof ZodError) return fromZodError(err);
    return errorResponse("INTERNAL", "Failed to parse request");
  }

  // photoKey can now be null (edit form sends null to clear).
  // Only a non-empty string is a candidate for orphan cleanup.
  const newPhotoKey = input.photoKey ?? undefined;
  let newPhotoToCleanup: string | undefined = newPhotoKey;
  let oldPhotoToCleanup: string | undefined;
  let statusCode = 500;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.record.findUnique({
        where: { id },
        include: { wine: true },
      });
      if (!current) {
        statusCode = 404;
        return null;
      }

      const hasName = "name" in input && input.name !== undefined;
      const hasVintage = "vintage" in input && input.vintage !== undefined;
      const rekeyRequested = hasName || hasVintage;

      const newNormalized = hasName
        ? normalizeName(input.name as string)
        : current.wine.normalizedName;
      const newVintage = hasVintage ? (input.vintage as number | null) : current.wine.vintage;

      const keyChanged =
        rekeyRequested &&
        (newNormalized !== current.wine.normalizedName || newVintage !== current.wine.vintage);

      // Map input → Record column names.
      const dataUpdate = buildRecordUpdate(input);

      let finalWineId = current.wineId;
      let wineMerged = false;

      if (keyChanged) {
        // Locate target Wine (findFirst: compound-unique-with-nullable).
        let target = await tx.wine.findFirst({
          where: { normalizedName: newNormalized, vintage: newVintage },
          select: { id: true },
        });
        if (!target) {
          // Create new Wine. displayName = input.name (fresh spelling)
          // when name was part of the edit; otherwise inherit the
          // source Wine's displayName.
          const displayName = hasName ? (input.name as string) : current.wine.displayName;
          target = await tx.wine.create({
            data: {
              displayName,
              normalizedName: newNormalized,
              vintage: newVintage,
            },
            select: { id: true },
          });
        }
        finalWineId = target.id;
        wineMerged = target.id !== current.wineId;
      }

      const updated = await tx.record.update({
        where: { id },
        data: {
          ...dataUpdate,
          ...(finalWineId !== current.wineId && { wineId: finalWineId }),
        },
      });

      // Cascade: if the source wine has no records left, delete it.
      let wineDeleted = false;
      if (wineMerged) {
        const remaining = await tx.record.count({ where: { wineId: current.wineId } });
        if (remaining === 0) {
          await tx.wine.delete({ where: { id: current.wineId } });
          wineDeleted = true;
        }
      }

      // Capture old photoKey for post-commit cleanup.
      if (newPhotoKey && current.photoKey && current.photoKey !== newPhotoKey) {
        oldPhotoToCleanup = current.photoKey;
      }

      // Record now committed; caller is responsible; don't clean up
      // the new photo on success.
      newPhotoToCleanup = undefined;
      statusCode = 200;
      return { record: updated, wineMerged, wineDeleted, wineId: finalWineId };
    });

    if (!result) {
      return errorResponse("NOT_FOUND", "Record not found");
    }
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("PATCH /api/records/[id] failed", err);
    return errorResponse("INTERNAL", "Failed to update record");
  } finally {
    // New-photo cleanup (failure paths): best-effort sweep.
    if (newPhotoToCleanup) {
      await deletePhoto(newPhotoToCleanup).catch(() => {});
    }
    // Old-photo cleanup (success path only): post-commit FS I/O.
    if (statusCode === 200 && oldPhotoToCleanup) {
      await deletePhoto(oldPhotoToCleanup).catch(() => {});
    }
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;

  let photoToCleanup: string | undefined;
  let responseShape: { recordId: string; wineDeleted: boolean; wineId: string } | null = null;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.record.findUnique({
        where: { id },
        select: { id: true, wineId: true, photoKey: true },
      });
      if (!current) return null;

      await tx.record.delete({ where: { id } });

      const remaining = await tx.record.count({ where: { wineId: current.wineId } });
      let wineDeleted = false;
      if (remaining === 0) {
        await tx.wine.delete({ where: { id: current.wineId } });
        wineDeleted = true;
      }

      return {
        recordId: current.id,
        wineId: current.wineId,
        photoKey: current.photoKey,
        wineDeleted,
      };
    });

    if (!result) {
      return errorResponse("NOT_FOUND", "Record not found");
    }

    photoToCleanup = result.photoKey ?? undefined;
    responseShape = {
      recordId: result.recordId,
      wineDeleted: result.wineDeleted,
      wineId: result.wineId,
    };
    return NextResponse.json(responseShape, { status: 200 });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("DELETE /api/records/[id] failed", err);
    return errorResponse("INTERNAL", "Failed to delete record");
  } finally {
    if (photoToCleanup) {
      await deletePhoto(photoToCleanup).catch(() => {});
    }
  }
}

/** Map the Zod-validated update input to Record columns. */
function buildRecordUpdate(input: ReturnType<typeof UpdateRecordSchema.parse>) {
  const out: Record<string, unknown> = {};
  if ("price" in input && input.price !== undefined) out.price = input.price;
  if ("rating" in input) out.rating = input.rating ?? null;
  if ("tastingDate" in input && input.tastingDate !== undefined) {
    out.tastingDate = new Date(input.tastingDate);
  }
  if ("tastingNote" in input) out.notes = input.tastingNote ?? null;
  if ("purchaseLocation" in input) out.purchasePlace = input.purchaseLocation ?? null;
  if ("photoKey" in input) out.photoKey = input.photoKey ?? null;
  return out;
}
