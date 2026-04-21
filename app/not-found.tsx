import Link from "next/link";

export default function NotFound() {
  return (
    <section className="flex flex-col items-center justify-center py-24 text-center">
      <p className="text-base text-neutral-600">페이지를 찾을 수 없습니다.</p>
      <Link
        href="/"
        className="mt-4 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800"
      >
        목록으로
      </Link>
    </section>
  );
}
