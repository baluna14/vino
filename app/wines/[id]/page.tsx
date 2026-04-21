import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { PriceTrendChart } from "@/components/PriceTrendChart";
import { Timeline } from "@/components/Timeline";

export const dynamic = "force-dynamic";

/**
 * Wine detail — US2 + US4 surface.
 *
 * Server component queries Prisma directly (matches T024's pattern
 * per plan.md's "no service layer" decision). Pulls the wine with
 * its records in one query; derives price-trend and vintage
 * aggregates inline the same way T029's handler does. Calling our
 * own JSON API would just be an extra hop.
 *
 * 404 via notFound() when the id doesn't resolve. US4's compare
 * link is rendered when ≥1 sibling vintage exists; the compare
 * page itself lands in T039.
 */
export default async function WineDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const wine = await prisma.wine.findUnique({
    where: { id },
    include: {
      records: { orderBy: { tastingDate: "desc" } },
    },
  });

  if (!wine) {
    notFound();
  }

  const priceTrend = [...wine.records]
    .sort((a, b) => a.tastingDate.getTime() - b.tastingDate.getTime())
    .map((r) => ({ date: r.tastingDate, price: r.price }));

  const siblingCount = await prisma.wine.count({
    where: {
      normalizedName: wine.normalizedName,
      NOT: { id: wine.id },
    },
  });

  return (
    <article className="flex flex-col gap-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{wine.displayName}</h1>
          <p className="mt-1 text-sm text-neutral-500">
            {wine.vintage != null ? `${wine.vintage} · ` : "NV · "}
            {wine.records.length}회
          </p>
        </div>
        <div className="flex items-center gap-3">
          {siblingCount > 0 && (
            <Link
              href={`/wines/compare?name=${encodeURIComponent(wine.normalizedName)}`}
              className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 shadow-sm transition hover:bg-neutral-50"
            >
              빈티지 비교
            </Link>
          )}
          <Link
            href={`/wines/${wine.id}/records/new`}
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800"
          >
            기록 추가
          </Link>
        </div>
      </header>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
          가격 추이
        </h2>
        <div className="mt-3">
          <PriceTrendChart points={priceTrend} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">기록</h2>
        <div className="mt-3">
          {wine.records.length === 0 ? (
            <p className="text-sm text-neutral-600">기록이 없습니다.</p>
          ) : (
            <Timeline records={wine.records} />
          )}
        </div>
      </section>
    </article>
  );
}
