import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { EditRecordForm } from "./EditRecordForm";

export const dynamic = "force-dynamic";

/**
 * Server wrapper — loads the Record + its Wine + the Wine's
 * record count so the client form knows (a) pre-fill values and
 * (b) whether this is the Wine's last Record (affects the delete
 * confirmation copy).
 *
 * The form itself is a client component (EditRecordForm.tsx);
 * keeping the wrapper on the server avoids an extra roundtrip to
 * GET /api/records/[id] just to render.
 */
export default async function EditRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const record = await prisma.record.findUnique({
    where: { id },
    include: {
      wine: {
        include: { _count: { select: { records: true } } },
      },
    },
  });
  if (!record) notFound();

  return (
    <EditRecordForm
      initial={{
        recordId: record.id,
        wineId: record.wineId,
        name: record.wine.displayName,
        vintage: record.wine.vintage,
        price: record.price,
        rating: record.rating,
        tastingDate: record.tastingDate.toISOString().slice(0, 10),
        tastingNote: record.notes,
        purchaseLocation: record.purchasePlace,
        photoKey: record.photoKey,
        isLastRecordOfWine: record.wine._count.records === 1,
      }}
    />
  );
}
