import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { VintageCompareTable } from "@/components/VintageCompareTable";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ name?: string | string[] }>;

/**
 * Vintage comparison (US4).
 *
 * URL: /wines/compare?name=<normalizedName>. The caller is
 * expected to pass an already-normalized name — T032 generates
 * this link directly from wine.normalizedName, and T039's own
 * back-links use the same shape.
 *
 * Loads every wine with that normalizedName + all their records,
 * then hands off to VintageCompareTable for rendering.
 *
 * 0 wines → notFound(). 1 wine → still renders (one column);
 * not an error state.
 */
export default async function CompareVintagesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const raw = (await searchParams).name;
  const name = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  if (!name) notFound();

  const wines = await prisma.wine.findMany({
    where: { normalizedName: name },
    orderBy: { vintage: "asc" },
    include: {
      records: {
        orderBy: { tastingDate: "desc" },
      },
    },
  });

  if (wines.length === 0) notFound();

  const columns = wines.map((w) => {
    const prices = w.records.map((r) => r.price);
    const ratings = w.records.map((r) => r.rating).filter((r): r is number => r != null);
    // Sample note = newest record's note. `records` is already
    // sorted newest-first, so records[0]?.notes covers it.
    const sampleNote = w.records.find((r) => r.notes)?.notes ?? null;
    return {
      wineId: w.id,
      vintage: w.vintage,
      recordCount: w.records.length,
      minPrice: prices.length > 0 ? Math.min(...prices) : null,
      maxPrice: prices.length > 0 ? Math.max(...prices) : null,
      avgRating: ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      sampleNote,
    };
  });

  const displayName = wines[0].displayName;

  return (
    <article className="flex flex-col gap-6">
      <header className="flex items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{displayName} · 빈티지 비교</h1>
          <p className="mt-1 text-sm text-neutral-500">
            같은 이름의 와인 {wines.length}개 빈티지를 비교합니다.
          </p>
        </div>
        <Link href="/" className="text-sm text-neutral-600 hover:text-neutral-900">
          목록으로
        </Link>
      </header>

      <VintageCompareTable columns={columns} />
    </article>
  );
}
