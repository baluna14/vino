import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import SearchBar from "@/components/SearchBar";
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
            <div className="flex-1">
              {/* Suspense boundary required by Next 15 because SearchBar
                  calls useSearchParams(); without this, static
                  prerender bails on every page in the shell. */}
              <Suspense fallback={null}>
                <SearchBar />
              </Suspense>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl p-6">{children}</main>
      </body>
    </html>
  );
}
