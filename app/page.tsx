/*
 * Home — wine list.
 *
 * This page is a placeholder scaffold. US1 (T024) replaces this with a
 * server component that queries Prisma for the wine list and renders
 * <WineCard /> entries or the "기록이 없습니다" empty state.
 */
export default function HomePage() {
  return (
    <section>
      <h1 className="text-2xl font-semibold">와인 목록</h1>
      <p className="mt-2 text-sm text-neutral-600">
        기록이 없습니다.{" "}
        {/* TODO(T024): swap placeholder copy for the real empty state + "새 와인 추가" CTA. */}
      </p>
    </section>
  );
}
