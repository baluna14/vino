"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type PriceTrendPoint = {
  date: Date | string;
  price: number;
};

/**
 * Price trend for a single wine (FR-011). Client component because
 * Recharts renders into a DOM ref.
 *
 * Under two data points the chart is replaced with a "데이터 부족"
 * message and a plain list fallback (spec Edge Case: "같은 와인
 * 동일 빈티지에 기록이 1건만 있을 때는 데이터 부족"). Caller is
 * expected to pass points sorted ascending by date — matches
 * T029's priceTrend shape.
 */
export function PriceTrendChart({ points }: { points: PriceTrendPoint[] }) {
  const normalized = points.map((p) => ({
    date: typeof p.date === "string" ? p.date.slice(0, 10) : p.date.toISOString().slice(0, 10),
    price: p.price,
  }));

  if (normalized.length < 2) {
    return (
      <div className="rounded-md border border-neutral-200 bg-neutral-50 p-4">
        <p className="text-sm text-neutral-600">
          데이터 부족 — 기록이 2건 이상이면 추이가 표시됩니다.
        </p>
        {normalized.length === 1 && (
          <p className="mt-2 text-sm text-neutral-700">
            {normalized[0].date} · {normalized[0].price.toLocaleString()}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <LineChart data={normalized} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
          <XAxis dataKey="date" tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} width={60} />
          <Tooltip />
          <Line type="monotone" dataKey="price" stroke="#171717" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
