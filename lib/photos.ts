import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

/**
 * Photo storage helper for the Wine Journal.
 *
 * Files live under ./data/photos/. Each save produces two files:
 *   <uuid>.{jpg|png|webp}      — the original (HEIC is converted to JPEG).
 *   <uuid>_thumb.jpg           — a 400px-wide JPEG thumbnail used in cards.
 *
 * The UUID is not tied to a Record id — photos are uploaded first and
 * then referenced by photoKey when the Record is created. If the DB
 * write fails, the calling handler is expected to call deletePhoto()
 * to sweep the orphan (FR-003, research.md §R2).
 */

const PHOTOS_DIR = path.resolve(process.cwd(), "data", "photos");
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB — FR-003 / plan constraints.
const THUMB_WIDTH = 400;
const THUMB_SUFFIX = "_thumb.jpg";

type SupportedMime = "image/jpeg" | "image/png" | "image/webp" | "image/heic";

const EXT_BY_MIME: Record<SupportedMime, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "jpg", // server-side converted to JPEG
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export class PhotoError extends Error {
  constructor(
    public code: "PHOTO_TOO_LARGE" | "PHOTO_UNSUPPORTED_TYPE" | "PHOTO_PROCESSING_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "PhotoError";
  }
}

function assertSupportedMime(mime: string): asserts mime is SupportedMime {
  if (!(mime in EXT_BY_MIME)) {
    throw new PhotoError("PHOTO_UNSUPPORTED_TYPE", `Unsupported photo MIME type: ${mime}`);
  }
}

async function ensureDir(): Promise<void> {
  await mkdir(PHOTOS_DIR, { recursive: true });
}

/**
 * Persist an uploaded photo and a thumbnail. Returns the storage key
 * (filename without directory), which the caller should store on the
 * Record row. On failure, this function ensures no orphan files are
 * left behind.
 */
export async function savePhoto(buffer: Buffer, mimeType: string): Promise<{ key: string }> {
  if (buffer.byteLength > MAX_BYTES) {
    throw new PhotoError("PHOTO_TOO_LARGE", `Photo exceeds ${MAX_BYTES} bytes`);
  }
  assertSupportedMime(mimeType);

  await ensureDir();

  const uuid = randomUUID();
  const ext = EXT_BY_MIME[mimeType];
  const key = `${uuid}.${ext}`;
  const originalPath = path.join(PHOTOS_DIR, key);
  const thumbPath = path.join(PHOTOS_DIR, `${uuid}${THUMB_SUFFIX}`);

  // Step 1: prepare the "original" bytes. HEIC gets transcoded to JPEG
  // so downstream consumers never have to ask about HEIC support.
  let originalBytes: Buffer;
  try {
    if (mimeType === "image/heic") {
      originalBytes = await sharp(buffer).rotate().jpeg({ quality: 90 }).toBuffer();
    } else {
      originalBytes = buffer;
    }
  } catch (err) {
    throw new PhotoError(
      "PHOTO_PROCESSING_FAILED",
      `Failed to decode photo (likely missing HEIC support or corrupt file): ${String(err)}`,
    );
  }

  // Step 2: write original first, then thumbnail. If the thumbnail step
  // fails, roll back the original so we never leave a half-saved pair.
  await writeFile(originalPath, originalBytes);
  try {
    const thumbBytes = await sharp(buffer)
      .rotate() // bake EXIF orientation so portrait phone photos display right
      .resize({ width: THUMB_WIDTH })
      .jpeg({ quality: 80 })
      .toBuffer();
    await writeFile(thumbPath, thumbBytes);
  } catch (err) {
    // Roll back the already-written original. Swallow unlink errors —
    // we're already on the failure path and the surfacing error is the
    // thumbnail failure.
    await unlink(originalPath).catch(() => {});
    throw new PhotoError("PHOTO_PROCESSING_FAILED", `Thumbnail generation failed: ${String(err)}`);
  }

  return { key };
}

/**
 * Read the original photo bytes and a Content-Type for serving.
 * Throws an Error with `code: "ENOENT"` if the key doesn't exist
 * (callers translate to HTTP 404).
 */
export async function readPhoto(key: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const filePath = safeResolve(key);
  const buffer = await readFile(filePath);
  const ext = key.split(".").pop() ?? "";
  const mimeType = MIME_BY_EXT[ext] ?? "application/octet-stream";
  return { buffer, mimeType };
}

/**
 * Read the thumbnail variant for a given original key. Falls back to
 * the original if the thumbnail doesn't exist (defensive — the pair
 * is meant to exist atomically, but a concurrent delete could have
 * landed in between).
 */
export async function getThumbnail(key: string): Promise<Buffer> {
  const uuid = key.split(".")[0];
  const thumbPath = safeResolve(`${uuid}${THUMB_SUFFIX}`);
  try {
    return await readFile(thumbPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      // Fall back to the original.
      const { buffer } = await readPhoto(key);
      return buffer;
    }
    throw err;
  }
}

/**
 * Remove both the original and its thumbnail. Idempotent: missing
 * files are not an error (an orphan-cleanup caller may race with a
 * successful delete from another path). Any other filesystem error
 * propagates.
 */
export async function deletePhoto(key: string): Promise<void> {
  const uuid = key.split(".")[0];
  const originalPath = safeResolve(key);
  const thumbPath = safeResolve(`${uuid}${THUMB_SUFFIX}`);

  await Promise.all([quietUnlink(originalPath), quietUnlink(thumbPath)]);
}

async function quietUnlink(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

/**
 * Resolve a key to an absolute path, rejecting path-traversal attempts.
 * A key must be a flat filename — no slashes, no leading dots.
 */
function safeResolve(key: string): string {
  if (key.includes("/") || key.includes("\\") || key.startsWith(".")) {
    throw new PhotoError("PHOTO_UNSUPPORTED_TYPE", `Invalid photo key: ${key}`);
  }
  return path.join(PHOTOS_DIR, key);
}
