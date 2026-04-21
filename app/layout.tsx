import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wine Journal",
  description: "Personal wine journal.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased">
        <header className="border-b border-neutral-200 bg-white">
          <div className="mx-auto flex h-14 max-w-4xl items-center gap-4 px-6">
            <Link href="/" className="text-lg font-semibold">
              Wine Journal
            </Link>
            {/*
              SearchBar slot — to be implemented in US3 (T023/T038).
              Kept as a reserved empty flex region so the header height
              (h-14) and layout don't shift when the component mounts.
            */}
            <div className="flex-1" data-slot="search-bar" />
          </div>
        </header>
        <main className="mx-auto max-w-4xl p-6">{children}</main>
      </body>
    </html>
  );
}
