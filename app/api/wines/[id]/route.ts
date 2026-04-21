import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { errorResponse } from "@/lib/errors";

/**
 * GET /api/wines/[id]
 *
 * Returns the Wine detail shape consumed by /wines/[id] and (later)
 * /wines/compare:
 *
 *   {
 *     wine:      { id, displayName, vintage, coverPhotoKey, ... },
 *     records:   [ ...sorted newest first ],
 *     priceTrend:[ { date, price } ... sorted oldest first ],
 *     vintages:  [ { wineId, vintage, avgRating, minPrice, maxPrice, recordCount } ... ]
 *   }
 *
 * `vintages` includes sibling wines that share the same
 * `normalizedName` (different vintages of the same wine); US4
 * (T039) consumes this for the side-by-side comparison. Computed
 * in the handler — no service layer, plan.md §structure decision.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;

  const wine = await prisma.wine.findUnique({
    where: { id },
    include: {
      records: {
        orderBy: { tastingDate: "desc" },
      },
    },
  });

  if (!wine) {
    return errorResponse("NOT_FOUND", "Wine not found");
  }

  const priceTrend = [...wine.records]
    .sort((a, b) => a.tastingDate.getTime() - b.tastingDate.getTime())
    .map((r) => ({ date: r.tastingDate, price: r.price }));

  // Sibling wines (same normalizedName, any vintage) for the
  // vintage-compare view. Each row in `vintages` summarizes one
  // wine's records.
  const siblings = await prisma.wine.findMany({
    where: { normalizedName: wine.normalizedName },
    include: {
      records: {
        select: { price: true, rating: true },
      },
    },
  });

  const vintages = siblings.map((w) => {
    const prices = w.records.map((r) => r.price);
    const ratings = w.records.map((r) => r.rating).filter((r): r is number => r != null);
    return {
      wineId: w.id,
      vintage: w.vintage,
      recordCount: w.records.length,
      minPrice: prices.length > 0 ? Math.min(...prices) : null,
      maxPrice: prices.length > 0 ? Math.max(...prices) : null,
      avgRating: ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    };
  });

  return NextResponse.json({
    wine: {
      id: wine.id,
      displayName: wine.displayName,
      normalizedName: wine.normalizedName,
      vintage: wine.vintage,
      coverPhotoKey: wine.coverPhotoKey,
      createdAt: wine.createdAt,
    },
    records: wine.records,
    priceTrend,
    vintages,
  });
}
