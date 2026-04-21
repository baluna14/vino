import Link from "next/link";
import { prisma } from "@/lib/db";
import { WineCard } from "@/components/WineCard";

// Always render on request so the list reflects the latest POST
// immediately. The MVP doesn't need fine-grained revalidatePath /
// cache-tag plumbing at this scale.
export const dynamic = "force-dynamic";

/**
 * Home — wine list.
 *
 * Server component queries Prisma directly per plan.md's
 * "no service layer" structure decision. A single query pulls
 * each wine with its record count and newest record's photoKey
 * so the cards can render without an N+1 follow-up.
 *
 * `searchParams.q` is intentionally ignored here. T035 (Phase 5,
 * US3) owns the q filtering logic — T024 only renders the full
 * list and the empty state. Today, visiting /?q=foo renders the
 * same list as /.
 */
export default async function HomePage() {
  const wines = await prisma.wine.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { records: true } },
      records: {
        orderBy: { tastingDate: "desc" },
        take: 1,
        select: { photoKey: true },
      },
    },
  });

  if (wines.length === 0) {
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
        <h1 className="text-2xl font-semibold">와인 목록</h1>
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
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
