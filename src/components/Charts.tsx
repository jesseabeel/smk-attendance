export const YEAR_COLORS: Record<number, string> = {
  2021: "var(--year-2021)",
  2022: "var(--year-2022)",
  2023: "var(--year-2023)",
  2024: "var(--year-2024)",
  2025: "var(--year-2025)",
  2026: "var(--year-2026)",
};

const LATER_YEAR_COLORS = ["var(--chart-other)", "var(--chart-elem)", "var(--chart-prek)", "var(--chart-kids)"];

/** Color for a year that is not in the 2021–2026 palette. Existing years keep their assigned color. */
export function yearColor(year: number): string {
  return YEAR_COLORS[year] ?? LATER_YEAR_COLORS[Math.abs(year) % LATER_YEAR_COLORS.length];
}

export const stroke = {
  grid: "var(--chart-grid)",
  total: "var(--chart-total)",
  kids: "var(--chart-kids)",
  volunteer: "var(--chart-volunteer)",
  ma4: "var(--chart-ma4)",
  ma8: "var(--chart-ma8)",
  marker: "var(--chart-marker)",
  nursery: "var(--chart-nursery)",
  prek: "var(--chart-prek)",
  elem: "var(--chart-elem)",
  ink: "var(--chart-ink)",
  sat5: "var(--chart-sat5)",
  sun9: "var(--chart-sun9)",
  sun1045: "var(--chart-sun1045)",
  other: "var(--chart-other)",
} as const;

export const axisTick = { fill: "var(--chart-axis)", fontSize: 11 };

export const legendStyle = { fontSize: 12, color: "var(--color-slate)" };

export const chartCursor = { stroke: "var(--chart-grid)", strokeWidth: 1, strokeDasharray: "3 4" };

export function SoftFill({ id, color, strong = false }: { id: string; color: string; strong?: boolean }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={color} stopOpacity={strong ? 0.92 : 0.36} />
      <stop offset="100%" stopColor={color} stopOpacity={strong ? 0.5 : 0.03} />
    </linearGradient>
  );
}

type TipItem = { name?: string; value?: number | string; color?: string };

export function ChartTip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TipItem[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate">{label}</p>
      <div className="space-y-1">
        {payload.map((item) => {
          const swatch = item.color && !item.color.startsWith("url(") ? item.color : "var(--color-slate)";
          return (
            <div key={`${item.name}-${item.color}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 text-xs tabular">
              <span className="flex min-w-0 items-center gap-1.5 text-slate">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: swatch }} />
                <span className="truncate">{item.name}</span>
              </span>
              <span className="font-semibold text-ink">
                {typeof item.value === "number" ? item.value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : item.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
