import Link from "next/link";

export type TimelineRecord = {
  id: string;
  tastingDate: Date | string;
  price: number;
  purchasePlace: string | null;
  rating: number | null;
  notes: string | null;
  photoKey: string | null;
};

/**
 * Vertical timeline of Records for a Wine. Pure presentational:
 * no fetching, no state. Expects the caller to have already sorted
 * newest-first (FR-010 allows either direction; we pick desc).
 *
 * Empty-array handling is the caller's responsibility — this
 * component renders a list; "no records" copy belongs to the page
 * (and a Wine with zero Records isn't supposed to exist anyway,
 * per FR-023).
 */
export function Timeline({ records }: { records: TimelineRecord[] }) {
  return (
    <ol className="relative flex flex-col gap-4 border-l border-neutral-200 pl-6">
      {records.map((r) => {
        const date = typeof r.tastingDate === "string" ? new Date(r.tastingDate) : r.tastingDate;
        const thumb = r.photoKey
          ? `/api/photos/${r.photoKey.replace(/\.(jpg|jpeg|png|webp)$/i, "_thumb.jpg")}`
          : null;
        return (
          <li key={r.id} className="relative">
            <span className="absolute -left-[29px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-neutral-400" />
            <div className="flex items-start gap-4 rounded-md border border-neutral-200 bg-white p-4 shadow-sm">
              {thumb && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumb} alt="" className="h-16 w-16 shrink-0 rounded-md object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <time className="text-sm font-medium text-neutral-900">
                    {date.toISOString().slice(0, 10)}
                  </time>
                  <span className="text-sm text-neutral-500">{r.price.toLocaleString()}</span>
                  {typeof r.rating === "number" && (
                    <span className="text-sm text-amber-600" aria-label={`rating ${r.rating} of 5`}>
                      ★ {r.rating}
                    </span>
                  )}
                </div>
                {r.purchasePlace && (
                  <p className="mt-1 text-sm text-neutral-500">{r.purchasePlace}</p>
                )}
                {r.notes && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-neutral-700">{r.notes}</p>
                )}
              </div>
              <Link
                href={`/records/${r.id}/edit`}
                aria-label={`${date.toISOString().slice(0, 10)} 기록 편집`}
                className="shrink-0 text-sm text-neutral-500 hover:text-neutral-900 hover:underline"
              >
                편집
              </Link>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
