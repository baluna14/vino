"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

/**
 * New-wine form (US1 golden path).
 *
 * Flow:
 *   1. User picks a file → immediately POST /api/photos → stash the
 *      returned key in state. The rest of the form continues
 *      independently. FR-003 (fields preserved on photo failure) is
 *      satisfied by the two-stage flow.
 *   2. Submit → POST /api/wines with JSON { …fields, photoKey }.
 *   3. 201 → router.push to /wines/<id>.
 *
 * Client-side validation is intentionally minimal. Zod on the server
 * is the source of truth. Keeping a second schema on the client would
 * drift.
 */

type PhotoStatus = "idle" | "uploading" | "success" | "error";

function translateFieldError(path: string, raw: string): string {
  if (path === "name") return "와인 이름을 입력해주세요";
  if (path === "price") return "가격은 0보다 커야 합니다";
  if (path === "rating") return "평점은 1~5 사이여야 합니다";
  if (path === "vintage") return "빈티지는 연도(정수)여야 합니다";
  return raw;
}

export default function NewWinePage() {
  // Suspense wrapper: useSearchParams() inside NewWineForm would
  // otherwise bail the whole page out of static prerender.
  return (
    <Suspense fallback={null}>
      <NewWineForm />
    </Suspense>
  );
}

function NewWineForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<PhotoStatus>("idle");
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [existingWineId, setExistingWineId] = useState<string | null>(null);

  // Seed the name input from ?name= for the search → "새 와인 등록"
  // hand-off (T036). The URL param wins only on the initial render;
  // subsequent edits are fully user-controlled.
  const [nameInput, setNameInput] = useState(searchParams.get("name") ?? "");

  // Controlled just enough to soft-warn on far-future vintages.
  // spec Edge Case: "미래 연도(예: 현재 연도+2 이상)는 경고하되 저장은 허용".
  const [vintageInput, setVintageInput] = useState("");
  const currentYear = new Date().getFullYear();
  const vintageNumber = vintageInput.trim() === "" ? null : Number(vintageInput);
  const isFutureVintage =
    vintageNumber != null && Number.isFinite(vintageNumber) && vintageNumber > currentYear + 1;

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
    const vintageRaw = (fd.get("vintage") as string | null)?.trim() ?? "";
    const ratingRaw = (fd.get("rating") as string | null)?.trim() ?? "";
    const tastingDateRaw = (fd.get("tastingDate") as string | null)?.trim() ?? "";

    const payload: Record<string, unknown> = {
      name: ((fd.get("name") as string | null) ?? "").trim(),
      price: priceRaw === "" ? NaN : Number(priceRaw),
      ...(vintageRaw !== "" && { vintage: Number(vintageRaw) }),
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
    setExistingWineId(null);

    try {
      const resp = await fetch("/api/wines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (resp.status === 201) {
        const { wine } = (await resp.json()) as { wine: { id: string } };
        router.push(`/wines/${wine.id}`);
        return;
      }

      const body = (await resp.json()) as {
        error: {
          code: string;
          message: string;
          fields?: Record<string, string>;
          existingWineId?: string;
        };
      };
      if (resp.status === 422 && body.error.fields) {
        const translated: Record<string, string> = {};
        for (const [path, msg] of Object.entries(body.error.fields)) {
          translated[path] = translateFieldError(path, msg);
        }
        setFieldErrors(translated);
      } else if (resp.status === 409 && body.error.existingWineId) {
        setExistingWineId(body.error.existingWineId);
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
      <h1 className="text-2xl font-semibold">새 와인 추가</h1>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <Field label="이름" htmlFor="name" error={fieldErrors.name}>
          <input
            id="name"
            name="name"
            type="text"
            required
            maxLength={255}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className={inputClass}
          />
        </Field>

        <Field label="빈티지 (연도)" htmlFor="vintage" error={fieldErrors.vintage}>
          <input
            id="vintage"
            name="vintage"
            type="number"
            min={1800}
            step={1}
            inputMode="numeric"
            placeholder="예: 2018 (없으면 비워두세요)"
            value={vintageInput}
            onChange={(e) => setVintageInput(e.target.value)}
            className={inputClass}
          />
          {isFutureVintage && !fieldErrors.vintage && (
            <p className="text-sm text-amber-700">미래 빈티지가 맞나요? 저장은 가능합니다.</p>
          )}
        </Field>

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

        {existingWineId && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            같은 이름과 빈티지의 와인이 이미 있습니다.{" "}
            <Link href={`/wines/${existingWineId}`} className="font-medium underline">
              기존 와인 보기
            </Link>
          </div>
        )}

        <div className="mt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting || photoStatus === "uploading"}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "저장 중…" : "저장"}
          </button>
          <Link href="/" className="text-sm text-neutral-600 hover:text-neutral-900">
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
