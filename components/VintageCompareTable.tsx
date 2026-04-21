import Link from "next/link";

export type VintageCompareColumn = {
  wineId: string;
  vintage: number | null;
  recordCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  avgRating: number | null;
  sampleNote: string | null;
};

/**
 * Side-by-side vintage comparison for a single wine name.
 *
 * One column per vintage row from the Wine table that shares a
 * normalizedName. Rows are fixed metric categories (평균 평점,
 * 최저가, 최고가, 기록 수, 샘플 노트). Null cells render as "—".
 *
 * vintage === null → "(빈티지 없음)" — spec Assumptions allow
 * non-vintage bottles; they surface here like any other vintage.
 *
 * Wrapped in overflow-x-auto so many vintages don't force the
 * layout to blow out on narrow screens.
 */
export function VintageCompareTable({ columns }: { columns: VintageCompareColumn[] }) {
  if (columns.length === 0) {
    return <p className="text-sm text-neutral-600">기록이 없습니다.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-md border border-neutral-200">
      <table className="min-w-full divide-y divide-neutral-200 text-sm">
        <thead className="bg-neutral-50">
          <tr>
            <th className="px-4 py-2 text-left font-medium text-neutral-500">항목</th>
            {columns.map((c) => (
              <th key={c.wineId} className="px-4 py-2 text-left font-medium text-neutral-900">
                <Link href={`/wines/${c.wineId}`} className="hover:underline">
                  {c.vintage != null ? c.vintage : "(빈티지 없음)"}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 bg-white">
          <Row label="평균 평점" values={columns.map((c) => formatRating(c.avgRating))} />
          <Row label="최저가" values={columns.map((c) => formatPrice(c.minPrice))} />
          <Row label="최고가" values={columns.map((c) => formatPrice(c.maxPrice))} />
          <Row label="기록 수" values={columns.map((c) => `${c.recordCount}`)} />
          <Row label="샘플 노트" values={columns.map((c) => c.sampleNote ?? "—")} />
        </tbody>
      </table>
    </div>
  );
}

function Row({ label, values }: { label: string; values: string[] }) {
  return (
    <tr>
      <th
        scope="row"
        className="whitespace-nowrap bg-neutral-50 px-4 py-2 text-left font-medium text-neutral-500"
      >
        {label}
      </th>
      {values.map((v, i) => (
        <td key={i} className="whitespace-pre-wrap px-4 py-2 align-top text-neutral-800">
          {v}
        </td>
      ))}
    </tr>
  );
}

function formatRating(r: number | null): string {
  if (r == null) return "—";
  return `★ ${r.toFixed(1)}`;
}

function formatPrice(p: number | null): string {
  if (p == null) return "—";
  return p.toLocaleString();
}
