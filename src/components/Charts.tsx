export const YEAR_COLORS: Record<number, string> = {
  2021: "#94A3B8",
  2022: "#64748B",
  2023: "#0D9488",
  2024: "#0F4C81",
  2025: "#D97706",
  2026: "#E11D48",
};

export const axisTick = { fill: "#475569", fontSize: 11 };

export function ChartTip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-ink">{label}</p>
      {payload.map((item) => (
        <div key={`${item.name}-${item.color}`} className="flex items-center justify-between gap-4 tabular">
          <span className="text-slate">{item.name}</span>
          <span className="font-semibold text-ink">
            {typeof item.value === "number" ? item.value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : item.value}
          </span>
        </div>
      ))}
    </div>
  );
}
