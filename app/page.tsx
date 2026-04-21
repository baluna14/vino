import Link from "next/link";
import { prisma } from "@/lib/db";
import { WineCard } from "@/components/WineCard";
import { normalizeName } from "@/lib/normalize";

// Always render on request so the list reflects the latest POST
// immediately. The MVP doesn't need fine-grained revalidatePath /
// cache-tag plumbing at this scale.
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ q?: string | string[] }>;

/**
 * Home — wine list + search results (US1 list + US3 search).
 *
 * Server component queries Prisma directly per plan.md's
 * "no service layer" decision. Two branches on `searchParams.q`:
 *
 *   q absent / blank → full wine list sorted by createdAt desc.
 *                      Empty → FR-013 "기록이 없습니다" + "새 와인 추가".
 *   q present        → wines filtered by normalizedName contains
 *                      normalize(q), ordered normalizedName + vintage
 *                      so same-name vintages surface contiguously.
 *                      Empty result → FR-009 "검색 결과 없음" + link
 *                      to /new?name=<q> (T036 pre-populates).
 *
 * The "기존 기록 있음" badge (FR-007, T037) is flipped on for
 * search-result renders — since a Wine only exists when it has
 * ≥1 Record, the badge is always applicable on hits and functions
 * as a reassurance cue rather than a gate.
 */
export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).q;
  const qRaw = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const q = qRaw ? normalizeName(qRaw) : "";
  const isSearching = q.length > 0;

  const wines = await prisma.wine.findMany({
    where: isSearching ? { normalizedName: { contains: q } } : undefined,
    orderBy: isSearching ? [{ normalizedName: "asc" }, { vintage: "asc" }] : { createdAt: "desc" },
    include: {
      _count: { select: { records: true } },
      records: {
        orderBy: { tastingDate: "desc" },
        take: 1,
        select: { photoKey: true },
      },
    },
  });

  // Empty — two different copies depending on whether the user searched.
  if (wines.length === 0) {
    if (isSearching) {
      return (
        <section className="flex flex-col items-center justify-center py-24 text-center">
          <p className="text-base text-neutral-600">검색 결과 없음</p>
          <Link
            href={`/new?name=${encodeURIComponent(qRaw)}`}
            className="mt-4 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800"
          >
            새 와인 등록
          </Link>
        </section>
      );
    }
    return (
      <section className="flex flex-col items-center justify-center py-24 text-center">
        <p className="text-base text-neutral-600">기록이 없습니다.</p>
        <Link
          href="/new"
          className="mt-4 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800"
        >
          새 와인 추가
        </Link>
      </section>
    );
  }

  return (
    <section>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {isSearching ? `검색 결과 (${wines.length})` : "와인 목록"}
        </h1>
        <Link
          href="/new"
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800"
        >
          새 와인 추가
        </Link>
      </div>

      <ul className="mt-6 flex flex-col gap-3">
        {wines.map((w) => (
          <li key={w.id}>
            <WineCard
              id={w.id}
              displayName={w.displayName}
              vintage={w.vintage}
              thumbnailKey={w.records[0]?.photoKey ?? w.coverPhotoKey ?? null}
              recordCount={w._count.records}
              showExistingBadge={isSearching}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
