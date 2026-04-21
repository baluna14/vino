"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Add-record form for an existing wine (US2).
 *
 * Structurally a trimmed copy of app/new/page.tsx (T025) minus the
 * name/vintage fields — those come from the Wine row — and minus
 * the 409 WINE_EXISTS path, which doesn't apply when the Wine
 * already exists. POST target is /api/wines/:id/records; success
 * redirects back to /wines/:id.
 *
 * The duplication with /new is intentional per plan.md: extract a
 * shared form only once the edit form (T043) gives us a third
 * caller. Two call-sites aren't enough for an abstraction.
 */

type PhotoStatus = "idle" | "uploading" | "success" | "error";

function translateFieldError(path: string, raw: string): string {
  if (path === "price") return "가격은 0보다 커야 합니다";
  if (path === "rating") return "평점은 1~5 사이여야 합니다";
  return raw;
}

export default function NewRecordPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const wineId = params.id;

  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<PhotoStatus>("idle");
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoStatus("uploading");
    setPhotoError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const resp = await fetch("/api/photos", { method: "POST", body: fd });
      const body = (await resp.json()) as
        | { photoKey: string }
        | { error: { code: string; message: string } };
      if (!resp.ok) {
        const err = (body as { error: { message: string } }).error;
        setPhotoStatus("error");
        setPhotoError(err?.message ?? "사진 업로드 실패");
        return;
      }
      setPhotoKey((body as { photoKey: string }).photoKey);
      setPhotoStatus("success");
    } catch {
      setPhotoStatus("error");
      setPhotoError("사진 업로드 실패");
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    const form = e.currentTarget;
    const fd = new FormData(form);

    const priceRaw = (fd.get("price") as string | null)?.trim() ?? "";
    const ratingRaw = (fd.get("rating") as string | null)?.trim() ?? "";
    const tastingDateRaw = (fd.get("tastingDate") as string | null)?.trim() ?? "";

    const payload: Record<string, unknown> = {
      price: priceRaw === "" ? NaN : Number(priceRaw),
      ...(ratingRaw !== "" && { rating: Number(ratingRaw) }),
      ...(tastingDateRaw !== "" && {
        tastingDate: new Date(tastingDateRaw).toISOString(),
      }),
      ...((fd.get("tastingNote") as string | null)?.trim() && {
        tastingNote: (fd.get("tastingNote") as string).trim(),
      }),
      ...((fd.get("purchaseLocation") as string | null)?.trim() && {
        purchaseLocation: (fd.get("purchaseLocation") as string).trim(),
      }),
      ...(photoKey && { photoKey }),
    };

    setSubmitting(true);
    setFieldErrors({});
    setGlobalError(null);

    try {
      const resp = await fetch(`/api/wines/${wineId}/records`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (resp.status === 201) {
        router.push(`/wines/${wineId}`);
        return;
      }

      const body = (await resp.json()) as {
        error: { code: string; message: string; fields?: Record<string, string> };
      };
      if (resp.status === 422 && body.error.fields) {
        const translated: Record<string, string> = {};
        for (const [path, msg] of Object.entries(body.error.fields)) {
          translated[path] = translateFieldError(path, msg);
        }
        setFieldErrors(translated);
      } else if (resp.status === 404) {
        setGlobalError("와인을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.");
      } else {
        setGlobalError(body.error.message || "서버 오류. 다시 시도해주세요");
      }
    } catch {
      setGlobalError("네트워크 오류. 다시 시도해주세요");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl">
      <h1 className="text-2xl font-semibold">기록 추가</h1>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <Field label="구매 가격" htmlFor="price" error={fieldErrors.price}>
          <input
            id="price"
            name="price"
            type="number"
            required
            min={0}
            step="0.01"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>

        <Field label="구매 위치" htmlFor="purchaseLocation">
          <input
            id="purchaseLocation"
            name="purchaseLocation"
            type="text"
            maxLength={255}
            placeholder="예: Vivino, 와인샵 이름"
            className={inputClass}
          />
        </Field>

        <Field label="시음 날짜" htmlFor="tastingDate">
          <input id="tastingDate" name="tastingDate" type="date" className={inputClass} />
        </Field>

        <Field label="평점 (1~5)" htmlFor="rating" error={fieldErrors.rating}>
          <input
            id="rating"
            name="rating"
            type="number"
            min={1}
            max={5}
            step={1}
            inputMode="numeric"
            className={inputClass}
          />
        </Field>

        <Field label="맛 메모" htmlFor="tastingNote">
          <textarea
            id="tastingNote"
            name="tastingNote"
            rows={4}
            maxLength={5000}
            className={`${inputClass} resize-y`}
          />
        </Field>

        <div className="flex flex-col gap-2">
          <label htmlFor="photo" className="text-sm font-medium text-neutral-700">
            사진 (선택)
          </label>
          <input
            id="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            onChange={handleFile}
            className="text-sm"
          />
          {photoStatus === "uploading" && (
            <p className="text-sm text-neutral-500">사진 업로드 중…</p>
          )}
          {photoStatus === "success" && photoKey && (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/photos/${photoKey.replace(/\.(jpg|jpeg|png|webp)$/i, "_thumb.jpg")}`}
                alt="업로드한 사진 미리보기"
                className="h-16 w-16 rounded-md object-cover"
              />
              <p className="text-sm text-emerald-700">사진 업로드 완료</p>
            </div>
          )}
          {photoStatus === "error" && (
            <p className="text-sm text-red-700">
              사진 업로드 실패{photoError ? ` — ${photoError}` : ""}. 다시 시도하거나 사진 없이
              저장할 수 있습니다.
            </p>
          )}
        </div>

        {globalError && <p className="text-sm text-red-700">{globalError}</p>}

        <div className="mt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting || photoStatus === "uploading"}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "저장 중…" : "저장"}
          </button>
          <Link
            href={`/wines/${wineId}`}
            className="text-sm text-neutral-600 hover:text-neutral-900"
          >
            취소
          </Link>
        </div>
      </form>
    </section>
  );
}

const inputClass =
  "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm outline-none transition focus:border-neutral-500";

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium text-neutral-700">
        {label}
      </label>
      {children}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
