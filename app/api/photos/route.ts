import { NextResponse } from "next/server";
import { errorResponse, fromPhotoError } from "@/lib/errors";
import { PhotoError, savePhoto } from "@/lib/photos";

/**
 * POST /api/photos
 *
 * Accepts a single `file` field as multipart/form-data, writes it
 * (and a thumbnail) under ./data/photos/, and returns the generated
 * photoKey. Clients then attach the key to a subsequent
 * POST /api/wines or POST /api/wines/[id]/records so the photo is
 * bound to a Record.
 *
 * See specs/001-wine-journal/contracts/api.md for the wire contract.
 */
export async function POST(req: Request): Promise<NextResponse> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("VALIDATION", "Expected multipart/form-data with a `file` field");
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return errorResponse("VALIDATION", "Missing `file` field", { file: "required" });
  }

  const mimeType = file.type || "application/octet-stream";
  const bytes = Buffer.from(await file.arrayBuffer());

  try {
    const { key } = await savePhoto(bytes, mimeType);
    return NextResponse.json({ photoKey: key }, { status: 201 });
  } catch (err) {
    if (err instanceof PhotoError) {
      return fromPhotoError(err);
    }
    return errorResponse("INTERNAL", "Failed to save photo");
  }
}
