import Link from "next/link";

export type WineCardProps = {
  id: string;
  displayName: string;
  vintage: number | null;
  thumbnailKey: string | null;
  rating?: number | null;
  recordCount?: number;
  showExistingBadge?: boolean;
};

/**
 * Single wine entry in list / search views.
 *
 * Pure presentational — no state, no fetching. Renders a link to the
 * wine detail page; all data comes via props. Thumbnail URL is
 * assembled from the photoKey inside the card (callers pass the key,
 * not a completed URL) so the URL format stays in one place.
 */
export function WineCard({
  id,
  displayName,
  vintage,
  thumbnailKey,
  rating,
  recordCount,
  showExistingBadge,
}: WineCardProps) {
  const thumbSrc = thumbnailKey
    ? `/api/photos/${thumbnailKey.replace(/\.(jpg|jpeg|png|webp)$/i, "_thumb.jpg")}`
    : null;

  return (
    <Link
      href={`/wines/${id}`}
      className="group flex items-center gap-4 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm transition hover:shadow-md"
    >
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-neutral-100">
        {thumbSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbSrc} alt="" className="h-full w-full object-cover" />
        ) : (
          <div
            aria-hidden
            className="flex h-full w-full items-center justify-center text-xl font-semibold text-neutral-400"
          >
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-base font-medium text-neutral-900">{displayName}</h3>
          {showExistingBadge && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              기존 기록 있음
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center gap-3 text-sm text-neutral-500">
          {vintage != null ? <span>{vintage}</span> : <span>NV</span>}
          {typeof rating === "number" && (
            <span aria-label={`rating ${rating} out of 5`}>★ {rating}</span>
          )}
          {typeof recordCount === "number" && recordCount > 0 && <span>{recordCount}회</span>}
        </div>
      </div>
    </Link>
  );
}
