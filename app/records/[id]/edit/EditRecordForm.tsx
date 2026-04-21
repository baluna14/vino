"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Edit-record form (T043).
 *
 * Third in the family after T025 (/new) and T033
 * (/wines/[id]/records/new). Per plan.md and the T043 design
 * notes, this stays a standalone copy — extraction of shared
 * bits (usePhotoUpload hook, translateFieldError util) is queued
 * for T046 polish and explicitly does NOT include a full
 * <RecordForm> component (mode branching would produce a God
 * component).
 *
 * Differences vs the create forms:
 *   - Initial values populated from server-side Prisma load.
 *   - Name + vintage fields present (like T025, unlike T033),
 *     and editable — re-key semantics live server-side in T042.
 *   - No 409 handling: the merge-on-edit path is silent on the
 *     backend. On success, response.wineId may differ from the
 *     record's original wine.id — we redirect to that final wine.
 *   - Delete button. Confirmation copy varies by whether this is
 *     the Wine's last Record (server-side gated via initial prop).
 *   - Existing photoKey renders as a preview below the file input.
 */

type PhotoStatus = "idle" | "uploading" | "success" | "error";

export type EditRecordInitial = {
  recordId: string;
  wineId: string;
  name: string;
  vintage: number | null;
  price: number;
  rating: number | null;
  tastingDate: string; // YYYY-MM-DD
  tastingNote: string | null;
  purchaseLocation: string | null;
  photoKey: string | null;
  isLastRecordOfWine: boolean;
};

function translateFieldError(path: string, raw: string): string {
  if (path === "name") return "와인 이름을 입력해주세요";
  if (path === "price") return "가격은 0보다 커야 합니다";
  if (path === "rating") return "평점은 1~5 사이여야 합니다";
  if (path === "vintage") return "빈티지는 연도(정수)여야 합니다";
  return raw;
}

export function EditRecordForm({ initial }: { initial: EditRecordInitial }) {
  const router = useRouter();

  // Form field state (controlled where it matters).
  const [nameInput, setNameInput] = useState(initial.name);
  const [vintageInput, setVintageInput] = useState(
    initial.vintage != null ? String(initial.vintage) : "",
  );
  const [priceInput, setPriceInput] = useState(String(initial.price));
  const [purchaseLocationInput, setPurchaseLocationInput] = useState(
    initial.purchaseLocation ?? "",
  );
  const [tastingDateInput, setTastingDateInput] = useState(initial.tastingDate);
  const [ratingInput, setRatingInput] = useState(
    initial.rating != null ? String(initial.rating) : "",
  );
  const [tastingNoteInput, setTastingNoteInput] = useState(initial.tastingNote ?? "");

  // Photo state. Seed with the existing key so a preview renders
  // immediately; subsequent uploads replace it.
  const [photoKey, setPhotoKey] = useState<string | null>(initial.photoKey);
  const [photoStatus, setPhotoStatus] = useState<PhotoStatus>(
    initial.photoKey ? "success" : "idle",
  );
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Future-vintage soft warning (same rule as T025).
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
    if (submitting || deleting) return;

    const payload: Record<string, unknown> = {
      name: nameInput.trim(),
      price: priceInput.trim() === "" ? NaN : Number(priceInput),
      purchaseLocation: purchaseLocationInput.trim() || null,
      tastingDate:
        tastingDateInput.trim() === "" ? undefined : new Date(tastingDateInput).toISOString(),
      rating: ratingInput.trim() === "" ? null : Number(ratingInput),
      tastingNote: tastingNoteInput.trim() || null,
      photoKey: photoKey ?? null,
      // vintage: key-present semantics — always send so the handler
      // knows whether to re-key. null means "non-vintage bottle".
      vintage: vintageInput.trim() === "" ? null : Number(vintageInput),
    };

    setSubmitting(true);
    setFieldErrors({});
    setGlobalError(null);

    try {
      const resp = await fetch(`/api/records/${initial.recordId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (resp.status === 200) {
        const { wineId } = (await resp.json()) as { wineId: string };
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
        setGlobalError("기록을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.");
      } else {
        setGlobalError(body.error.message || "서버 오류. 다시 시도해주세요");
      }
    } catch {
      setGlobalError("네트워크 오류. 다시 시도해주세요");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (submitting || deleting) return;
    const message = initial.isLastRecordOfWine
      ? "이 기록이 마지막입니다. 삭제하면 와인도 함께 사라집니다. 계속할까요?"
      : "이 기록을 삭제합니다. 계속할까요?";
    if (!confirm(message)) return;

    setDeleting(true);
    setGlobalError(null);
    try {
      const resp = await fetch(`/api/records/${initial.recordId}`, { method: "DELETE" });
      if (resp.status === 200) {
        const { wineDeleted, wineId } = (await resp.json()) as {
          wineDeleted: boolean;
          wineId: string;
        };
        router.push(wineDeleted ? "/" : `/wines/${wineId}`);
        return;
      }
      const body = (await resp.json()) as { error: { message: string } };
      setGlobalError(body.error?.message ?? "삭제에 실패했습니다.");
    } catch {
      setGlobalError("네트워크 오류. 다시 시도해주세요");
    } finally {
      setDeleting(false);
    }
  }

  const thumbSrc = photoKey
    ? `/api/photos/${photoKey.replace(/\.(jpg|jpeg|png|webp)$/i, "_thumb.jpg")}`
    : null;

  return (
    <section className="mx-auto max-w-xl">
      <h1 className="text-2xl font-semibold">기록 편집</h1>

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
            value={priceInput}
            onChange={(e) => setPriceInput(e.target.value)}
            className={inputClass}
          />
        </Field>

        <Field label="구매 위치" htmlFor="purchaseLocation">
          <input
            id="purchaseLocation"
            name="purchaseLocation"
            type="text"
            maxLength={255}
            value={purchaseLocationInput}
            onChange={(e) => setPurchaseLocationInput(e.target.value)}
            className={inputClass}
          />
        </Field>

        <Field label="시음 날짜" htmlFor="tastingDate">
          <input
            id="tastingDate"
            name="tastingDate"
            type="date"
            value={tastingDateInput}
            onChange={(e) => setTastingDateInput(e.target.value)}
            className={inputClass}
          />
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
            value={ratingInput}
            onChange={(e) => setRatingInput(e.target.value)}
            className={inputClass}
          />
        </Field>

        <Field label="맛 메모" htmlFor="tastingNote">
          <textarea
            id="tastingNote"
            name="tastingNote"
            rows={4}
            maxLength={5000}
            value={tastingNoteInput}
            onChange={(e) => setTastingNoteInput(e.target.value)}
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
          {photoStatus === "success" && thumbSrc && (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={thumbSrc}
                alt="업로드한 사진 미리보기"
                className="h-16 w-16 rounded-md object-cover"
              />
              <p className="text-sm text-emerald-700">
                {photoKey === initial.photoKey ? "현재 사진" : "사진 업로드 완료"}
              </p>
            </div>
          )}
          {photoStatus === "error" && (
            <p className="text-sm text-red-700">
              사진 업로드 실패{photoError ? ` — ${photoError}` : ""}. 다시 시도하거나 기존 사진을
              유지할 수 있습니다.
            </p>
          )}
        </div>

        {globalError && <p className="text-sm text-red-700">{globalError}</p>}

        <div className="mt-2 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting || deleting || photoStatus === "uploading"}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "저장 중…" : "저장"}
            </button>
            <Link
              href={`/wines/${initial.wineId}`}
              className="text-sm text-neutral-600 hover:text-neutral-900"
            >
              취소
            </Link>
          </div>

          <button
            type="button"
            onClick={handleDelete}
            disabled={submitting || deleting}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {deleting ? "삭제 중…" : "삭제"}
          </button>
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
