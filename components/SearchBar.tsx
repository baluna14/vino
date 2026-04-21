"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

/**
 * Header search input.
 *
 * T023 scope: controlled input + submit navigation to `/?q=<term>`.
 * The home page does not yet filter on `q` — that wiring lands in
 * T035/T038 when the server component reads `searchParams.q` and
 * passes a normalized pattern to Prisma.
 */
export default function SearchBar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get("q") ?? "");

  return (
    <form
      role="search"
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = q.trim();
        router.push(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
      }}
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="와인 검색..."
        aria-label="와인 검색"
        className="w-full rounded-md border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-sm outline-none transition focus:border-neutral-400 focus:bg-white"
      />
    </form>
  );
}
