import { errorResponse } from "@/lib/errors";
import { readPhoto } from "@/lib/photos";

/**
 * GET /api/photos/:key
 *
 * Streams a stored photo (original or thumbnail) back to the client.
 * The filesystem key is carried directly in the URL path so there's
 * a 1:1 mapping between storage and URL — no `?variant=thumb`
 * indirection.
 *
 * Cacheable for a year with `immutable`: keys are UUID-derived, so
 * the same URL cannot return different bytes. Saves I/O when the
 * wine list renders dozens of cards.
 */

// UUID (8-4-4-4-12 hex) with an optional `_thumb` suffix and a
// whitelisted extension. Rejecting anything else here gives us
// defense-in-depth on top of lib/photos' safeResolve path guard.
const KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(_thumb)?\.(jpg|jpeg|png|webp)$/i;

export async function GET(
  _req: Request,
  context: { params: Promise<{ key: string }> },
): Promise<Response> {
  const { key } = await context.params;

  if (!KEY_PATTERN.test(key)) {
    return errorResponse("NOT_FOUND", "Photo not found");
  }

  try {
    const { buffer, mimeType } = await readPhoto(key);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return errorResponse("NOT_FOUND", "Photo not found");
    }
    return errorResponse("INTERNAL", "Failed to read photo");
  }
}
