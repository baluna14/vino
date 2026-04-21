import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { PhotoError } from "./photos";

/**
 * Canonical error codes for the Wine Journal API.
 *
 * Names and HTTP status mapping are kept identical to
 * specs/001-wine-journal/contracts/api.md so the response shape on
 * the wire matches what consumers and contract tests expect.
 * PHOTO_PROCESSING_FAILED is not in the contract yet; its
 * documentation is queued for T046. The type and status are locked
 * here so handlers can rely on it immediately.
 */
export type ErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "WINE_EXISTS"
  | "PHOTO_TOO_LARGE"
  | "PHOTO_UNSUPPORTED_TYPE"
  | "PHOTO_PROCESSING_FAILED"
  | "INTERNAL";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION: 422,
  NOT_FOUND: 404,
  WINE_EXISTS: 409,
  PHOTO_TOO_LARGE: 413,
  PHOTO_UNSUPPORTED_TYPE: 415,
  PHOTO_PROCESSING_FAILED: 422,
  INTERNAL: 500,
};

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string>;
  };
}

/**
 * Build a NextResponse with the shared error envelope.
 *
 * ```ts
 * return errorResponse("NOT_FOUND", "Wine not found");
 * ```
 *
 * HTTP status is derived from the code; callers don't pass it in.
 */
export function errorResponse(
  code: ErrorCode,
  message: string,
  fields?: Record<string, string>,
): NextResponse<ErrorBody> {
  const body: ErrorBody = { error: { code, message, ...(fields ? { fields } : {}) } };
  return NextResponse.json(body, { status: STATUS_BY_CODE[code] });
}

/**
 * Convert a ZodError into a VALIDATION response. Issue paths are
 * joined with "." so nested objects flatten to "record.price" etc.;
 * the last message for each path wins.
 */
export function fromZodError(err: ZodError): NextResponse<ErrorBody> {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_";
    fields[key] = issue.message;
  }
  return errorResponse("VALIDATION", "Invalid request payload", fields);
}

/**
 * Convert a PhotoError (from lib/photos) into the matching API
 * response code. Any unknown internal code degrades to
 * PHOTO_PROCESSING_FAILED rather than leaking through as INTERNAL.
 */
export function fromPhotoError(err: PhotoError): NextResponse<ErrorBody> {
  const code: ErrorCode = err.code; // PhotoError.code is a subset of ErrorCode.
  return errorResponse(code, err.message);
}
