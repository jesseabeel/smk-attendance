import { useApp } from "../context/AppState";
import type { MetricKey, ServiceFilter } from "../lib/types";
import { METRIC_LABELS, SERVICE_LABELS } from "../lib/types";

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];

export function Filters() {
  const { dataset, filters, setFilters } = useApp();
  const years = [...new Set(dataset.weekends.filter((weekend) => weekend.counted).map((weekend) => weekend.year))].sort();
  const shownYears = years.length ? years : YEARS;

  return (
    <div className="no-print flex flex-col gap-3 rounded-2xl border border-line bg-white px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate">Year</span>
        <button
          type="button"
          onClick={() => setFilters({ ...filters, year: "all" })}
          className={chip(filters.year === "all")}
        >
          All
        </button>
        {shownYears.map((year) => (
          <button key={year} type="button" onClick={() => setFilters({ ...filters, year })} className={chip(filters.year === year)}>
            {year}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-slate">
          From
          <input
            type="date"
            value={filters.from ?? ""}
            onChange={(event) => setFilters({ ...filters, from: event.target.value || null })}
            className="rounded-md border border-line bg-alabaster px-2 py-1 text-ink"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-slate">
          To
          <input
            type="date"
            value={filters.to ?? ""}
            onChange={(event) => setFilters({ ...filters, to: event.target.value || null })}
            className="rounded-md border border-line bg-alabaster px-2 py-1 text-ink"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate">Service</span>
        {(["all", "sat5", "sun9", "sun1045"] as ServiceFilter[]).map((service) => (
          <button key={service} type="button" onClick={() => setFilters({ ...filters, service })} className={chip(filters.service === service)}>
            {service === "all" ? "All" : SERVICE_LABELS[service].replace(" PM", "").replace(" AM", "")}
          </button>
        ))}
        <span className="ml-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate">Category</span>
        {(Object.keys(METRIC_LABELS) as MetricKey[]).map((metric) => (
          <button key={metric} type="button" onClick={() => setFilters({ ...filters, metric })} className={chip(filters.metric === metric)}>
            {METRIC_LABELS[metric]}
          </button>
        ))}
      </div>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          checked={filters.excludeOutliers}
          onChange={(event) => setFilters({ ...filters, excludeOutliers: event.target.checked })}
          className="mt-1 accent-cobalt"
        />
        <span>
          <span className="font-medium">Exclude special-event outliers</span>
          <span className="mt-0.5 block text-xs leading-5 text-slate">
            Removes Easter, Kids Blast, Winter Blast, and nursery-only weekends from trends, averages, and pace. The latest weekend card and the official year total stay as counted.
          </span>
        </span>
      </label>
    </div>
  );
}

function chip(active: boolean): string {
  return `rounded-full px-3 py-1 text-xs font-semibold transition ${
    active ? "bg-cobalt text-white" : "bg-stone-100 text-slate hover:bg-stone-200"
  }`;
}
