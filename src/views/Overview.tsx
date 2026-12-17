import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTip, SoftFill, axisTick, chartCursor, stroke, yearColor } from "../components/Charts";
import { Badge, Card, Eyebrow, Stat, TrendPill } from "../components/ui";
import { useApp } from "../context/AppState";
import { formatLongDate, formatMonth, formatWeekend } from "../lib/dates";
import { deltaClass, formatDelta, formatInt, formatRatio, toneClass } from "../lib/format";
import { MILESTONES } from "../lib/milestones";
import {
  ageRatios,
  applesToApples,
  applyRange,
  applyTrend,
  average,
  kidVolunteerRatio,
  lastN,
  metricValue,
  monthlyMatrix,
  overallHealth,
  rollingAverage,
} from "../lib/metrics";
import { METRIC_LABELS, type MetricKey, type Weekend } from "../lib/types";

export function Overview() {
  const { dataset, filters } = useApp();
  const [series, setSeries] = useState({ total: true, kids: true, volunteer: false });
  const [showMa4, setShowMa4] = useState(true);
  const [showMa8, setShowMa8] = useState(false);
  const [hiddenYears, setHiddenYears] = useState<number[]>([]);
  const [marker, setMarker] = useState<string | null>("2026-08-23");

  const range = useMemo(() => applyRange(dataset.weekends, filters), [dataset, filters]);
  const trend = useMemo(() => applyTrend(dataset.weekends, filters), [dataset, filters]);
  const latest = range.at(-1) ?? null;
  const focusYear = filters.year === "all" ? (latest?.year ?? 2026) : filters.year;
  const newestYear = dataset.weekends.reduce(
    (max, weekend) => (weekend.counted && weekend.year > max ? weekend.year : max),
    0,
  );
  const accentYear = newestYear || focusYear;
  const countedYears = dataset.weekends.filter((weekend) => weekend.counted).map((weekend) => weekend.year);
  const yearSpan =
    countedYears.length === 0
      ? "2021–2026"
      : Math.min(...countedYears) === Math.max(...countedYears)
        ? String(Math.min(...countedYears))
        : `${Math.min(...countedYears)}–${Math.max(...countedYears)}`;

  const officialYear = useMemo(
    () =>
      dataset.weekends.filter((weekend) => {
        if (!weekend.counted || weekend.year !== focusYear) return false;
        if (filters.from && weekend.sunday < filters.from) return false;
        if (filters.to && weekend.sunday > filters.to) return false;
        return true;
      }),
    [dataset, focusYear, filters.from, filters.to],
  );

  const pacePool = useMemo(
    () =>
      dataset.weekends.filter((weekend) => {
        if (!weekend.counted) return false;
        if (filters.excludeOutliers && weekend.outlier) return false;
        if (weekend.year === focusYear) {
          if (filters.from && weekend.sunday < filters.from) return false;
          if (filters.to && weekend.sunday > filters.to) return false;
        }
        return true;
      }),
    [dataset, filters, focusYear],
  );
  const pace = applesToApples(pacePool, focusYear, filters.metric, filters.service);
  const focusPace = pace.find((row) => row.year === focusYear);
  const priorPace = pace.find((row) => row.year === focusYear - 1);

  const trendValues = (metric: MetricKey) => trend.map((weekend) => metricValue(weekend, metric, filters.service));
  const ma4 = rollingAverage(trendValues(filters.metric), 4);
  const ma8 = rollingAverage(trendValues(filters.metric), 8);
  const chartRows = trend.map((weekend, index) => ({
    sunday: weekend.sunday,
    label: formatWeekend(weekend.saturday, weekend.sunday),
    total: metricValue(weekend, "total", filters.service),
    kids: metricValue(weekend, "kids", filters.service),
    volunteer: metricValue(weekend, "volunteer", filters.service),
    ma4: ma4[index],
    ma8: ma8[index],
  }));

  const latestValue = latest ? metricValue(latest, filters.metric, filters.service) : null;
  const avg4 = average(lastN(trend, 4), filters.metric, filters.service);
  const kids4 = average(lastN(trend, 4), "kids", filters.service);
  const kids12 = average(lastN(trend, 12), "kids", filters.service);
  const total4 = average(lastN(trend, 4), "total", filters.service);
  const total12 = average(lastN(trend, 12), "total", filters.service);
  const vs4 = latest && avg4 ? metricValue(latest, filters.metric, filters.service) / avg4 - 1 : null;

  const recent16 = lastN(range, 16);
  const high = recent16.reduce<Weekend | null>((best, weekend) => {
    if (!best || metricValue(weekend, "total", "all") > metricValue(best, "total", "all")) return weekend;
    return best;
  }, null);
  const low = recent16.reduce<Weekend | null>((best, weekend) => {
    if (!best || metricValue(weekend, "total", "all") < metricValue(best, "total", "all")) return weekend;
    return best;
  }, null);

  const ratioWindow = lastN(trend, 12);
  const ratioKids = ratioWindow.reduce((sum, weekend) => sum + metricValue(weekend, "kids", filters.service), 0);
  const ratioVols = ratioWindow.reduce((sum, weekend) => sum + metricValue(weekend, "volunteer", filters.service), 0);
  const ratio = kidVolunteerRatio(ratioKids, ratioVols);
  const health = overallHealth(ageRatios(ratioWindow, filters.service));
  const latestRatio = latest ? kidVolunteerRatio(metricValue(latest, "kids", filters.service), metricValue(latest, "volunteer", filters.service)) : null;

  const years = [...new Set(trend.map((weekend) => weekend.year))].sort();
  const season = Array.from({ length: 53 }, (_, index) => {
    const week = index + 1;
    const row: Record<string, number | string | null> = { week: `W${week}` };
    for (const year of years) {
      const found = trend.find((weekend) => weekend.year === year && weekend.weekOfYear === week);
      row[String(year)] = found ? metricValue(found, filters.metric, filters.service) : null;
    }
    return row;
  });

  const cells = monthlyMatrix(trend, filters.metric, filters.service);
  const heatYears = [...new Set(trend.map((weekend) => weekend.year))].sort();
  const averages = heatYears.flatMap((year) =>
    Array.from({ length: 12 }, (_, month) => {
      const cell = cells.get(`${year}-${month + 1}`);
      return cell && cell.weekends ? cell.total / cell.weekends : null;
    }),
  ).filter((value): value is number => value != null);
  const minAvg = Math.min(...averages);
  const maxAvg = Math.max(...averages);

  const ytd = officialYear.reduce((sum, weekend) => sum + metricValue(weekend, filters.metric, filters.service), 0);
  const fullYear = filters.year === "all" && !filters.from && !filters.to;

  return (
    <div className="space-y-4" data-screen="overview">
      <header>
        <Eyebrow>Executive overview</Eyebrow>
        <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">How the rooms are actually filling</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate">
          Official weekend totals from the master workbook. In-grid kids, volunteers, staff, Elevate, and guests count. AWANA, out-of-grid rows, and Christmas Eve services kept off the grid do not. {filters.excludeOutliers ? "Special-event weekends are out of the trend lines." : "Easter, Kids Blast, and Winter Blast are still in the lines, marked when you select them."}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card hero className="lg:col-span-4">
          <Stat
            label={latest ? `Latest weekend · ${METRIC_LABELS[filters.metric]}` : "Latest weekend"}
            value={formatInt(latestValue)}
            detail={
              latest ? (
                <>
                  {formatWeekend(latest.saturday, latest.sunday)}
                  <span className="mt-1 block tabular">
                    Kids {formatInt(metricValue(latest, "kids", filters.service))} · Volunteers {formatInt(metricValue(latest, "volunteer", filters.service))} · Staff {formatInt(metricValue(latest, "staff", filters.service))}
                    {latest.guests ? ` · Guests ${formatInt(latest.guests)}` : ""}
                    {(latest.elevateKids ?? 0) + (latest.elevateVolunteers ?? 0) > 0
                      ? ` · Elevate ${formatInt((latest.elevateKids ?? 0) + (latest.elevateVolunteers ?? 0))}`
                      : ""}
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <TrendPill value={vs4}>{formatDelta(vs4)}</TrendPill>
                    <span>
                      vs the 4-weekend {filters.excludeOutliers ? "baseline" : "average"} ({formatInt(avg4)})
                    </span>
                  </span>
                  {latest.memo.elevateKids || latest.memo.parentsOtherAdults ? (
                    <span className="mt-1 block text-xs">
                      Kept out of this total: Elevate kids {formatInt(latest.memo.elevateKids)}, parents/other adults {formatInt(latest.memo.parentsOtherAdults)}.
                    </span>
                  ) : null}
                  {latest.outlier ? <span className="mt-2 block"><Badge tone="watch">Special-event weekend</Badge></span> : null}
                </>
              ) : (
                "No weekends in this filter."
              )
            }
          />
        </Card>
        <Card hero className="lg:col-span-5">
          <Stat
            label={fullYear ? `${focusYear} ${focusYear === accentYear ? "year to date" : "official total"}` : `${focusYear} in this date range`}
            value={formatInt(ytd)}
            detail={
              <>
                <span className="tabular">{formatInt(officialYear.length)} counted weekends · category {METRIC_LABELS[filters.metric].toLowerCase()}</span>
                <span className="mt-1 block">
                  Apples-to-apples pace uses the first {formatInt(focusPace?.weekends)} counted weekends of every year
                  {filters.excludeOutliers ? ", with special events removed" : ""}.
                  {priorPace ? (
                    <>
                      {" "}
                      <TrendPill value={focusPace && priorPace.total ? focusPace.total / priorPace.total - 1 : null}>
                        {formatDelta(focusPace && priorPace.total ? focusPace.total / priorPace.total - 1 : null)}
                      </TrendPill>{" "}
                      versus {priorPace.year} ({formatInt(priorPace.total)} through {priorPace.through ? formatLongDate(priorPace.through) : "—"}).
                    </>
                  ) : null}
                </span>
              </>
            }
          />
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate">
                <tr>
                  <th className="py-1 font-medium">Year</th>
                  <th className="py-1 text-right font-medium">Same-count total</th>
                  <th className="py-1 text-right font-medium">Through</th>
                  <th className="py-1 text-right font-medium">{focusYear} vs year</th>
                </tr>
              </thead>
              <tbody>
                {[...pace].reverse().map((row) => (
                  <tr key={row.year} className="data-row border-t border-line tabular">
                    <td className="py-1.5 font-semibold">{row.year}</td>
                    <td className="py-1.5 text-right">{formatInt(row.total)}</td>
                    <td className="py-1.5 text-right text-slate">{row.through ? formatLongDate(row.through) : "—"}</td>
                    <td className={`py-1.5 text-right ${deltaClass(row.year === focusYear ? null : row.deltaVsFocus)}`}>
                      {row.year === focusYear ? "—" : formatDelta(row.deltaVsFocus)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-1">
          <Card hero>
            <Eyebrow>Rolling average</Eyebrow>
            <p className="mt-2 text-sm text-slate">Kids · total</p>
            <p className="mt-1 tabular text-lg font-semibold">
              4 wk {formatInt(kids4)} · {formatInt(total4)}
            </p>
            <p className="tabular text-lg font-semibold">
              12 wk {formatInt(kids12)} · {formatInt(total12)}
            </p>
          </Card>
          <Card hero>
            <Eyebrow>Kids per volunteer</Eyebrow>
            <div className="mt-2 flex items-center gap-2">
              <p className="tabular text-3xl font-semibold">{formatRatio(latestRatio)}</p>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${toneClass(health.tone)}`}>{health.label}</span>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate">
              Latest weekend. The 12-weekend ratio is {formatRatio(ratio)}. Elevate is not in this ratio, so years stay comparable. The badge reads nursery, preschool, and elementary against their benchmarks, not the blended number alone.
            </p>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Extreme label="Highest of the last 16 weekends" weekend={high} />
        <Extreme label="Lowest of the last 16 weekends" weekend={low} />
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Eyebrow>{yearSpan}</Eyebrow>
            <h3 className="font-serif text-2xl text-ink">Attendance trajectory</h3>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Toggle on={series.total} onClick={() => setSeries({ ...series, total: !series.total })}>Total</Toggle>
            <Toggle on={series.kids} onClick={() => setSeries({ ...series, kids: !series.kids })}>Kids</Toggle>
            <Toggle on={series.volunteer} onClick={() => setSeries({ ...series, volunteer: !series.volunteer })}>Volunteers</Toggle>
            <Toggle on={showMa4} onClick={() => setShowMa4((value) => !value)}>4-wk avg</Toggle>
            <Toggle on={showMa8} onClick={() => setShowMa8((value) => !value)}>8-wk avg</Toggle>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {MILESTONES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMarker(item.sunday)}
              className={`pill rounded-full px-2.5 py-1 text-[11px] font-semibold ${marker === item.sunday ? "bg-cobalt text-on-cobalt" : "bg-mist text-slate hover:bg-mist-deep"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="mt-3 h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartRows} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <SoftFill id="ov-total" color={stroke.total} />
              </defs>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={28} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={48} tickFormatter={(value: number) => formatInt(value)} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              {series.total ? <Area type="monotone" dataKey="total" name="Total" stroke={stroke.total} fill="url(#ov-total)" strokeWidth={2} dot={false} isAnimationActive={false} /> : null}
              {series.kids ? <Line type="monotone" dataKey="kids" name="Kids" stroke={stroke.kids} strokeWidth={2} dot={false} isAnimationActive={false} /> : null}
              {series.volunteer ? <Line type="monotone" dataKey="volunteer" name="Volunteers" stroke={stroke.volunteer} strokeWidth={2} dot={false} isAnimationActive={false} /> : null}
              {showMa4 ? <Line type="monotone" dataKey="ma4" name="4-week average" stroke={stroke.ma4} strokeDasharray="4 4" dot={false} strokeWidth={1.5} isAnimationActive={false} /> : null}
              {showMa8 ? <Line type="monotone" dataKey="ma8" name="8-week average" stroke={stroke.ma8} strokeDasharray="2 4" dot={false} strokeWidth={1.5} isAnimationActive={false} /> : null}
              {marker ? <ReferenceLine x={marker} stroke={stroke.marker} strokeDasharray="3 3" /> : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        {marker ? <p className="mt-2 text-xs leading-5 text-slate">{MILESTONES.find((item) => item.sunday === marker)?.note} {marker === "2026-08-23" ? "Rooms 111/113 averaged 39.2 children on the 15 weekends that name those rooms (range 28–50). November 15, filled from Ministry Platform, adds 36 more under “3's (MP).”" : null}</p> : null}
      </Card>

      <Card>
        <Eyebrow>Seasonality</Eyebrow>
        <h3 className="font-serif text-2xl text-ink">The same week, every year</h3>
        <p className="mt-1 text-sm text-slate">Week 1 starts January 1. Each point is that Sunday’s {METRIC_LABELS[filters.metric].toLowerCase()}.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {years.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => setHiddenYears((current) => (current.includes(year) ? current.filter((item) => item !== year) : [...current, year]))}
              className={`pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${hiddenYears.includes(year) ? "bg-mist text-slate" : "bg-paper text-ink ring-1 ring-line"}`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: yearColor(year), opacity: hiddenYears.includes(year) ? 0.35 : 1 }} />
              {year}
            </button>
          ))}
        </div>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={season} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="week" tick={axisTick} minTickGap={16} />
              <YAxis tick={axisTick} width={48} tickFormatter={(value: number) => formatInt(value)} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              {years.filter((year) => !hiddenYears.includes(year)).map((year) => (
                <Line key={year} type="monotone" dataKey={String(year)} name={String(year)} stroke={yearColor(year)} strokeWidth={year === accentYear ? 2.5 : 1.5} dot={false} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <Eyebrow>Monthly matrix</Eyebrow>
        <h3 className="font-serif text-2xl text-ink">Average weekend, and the change from last year</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-1 text-center text-xs">
            <thead>
              <tr className="text-slate">
                <th className="text-left font-medium">Year</th>
                {Array.from({ length: 12 }, (_, month) => (
                  <th key={month} className="font-medium">{formatMonth(month + 1)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatYears.map((year) => (
                <tr key={year}>
                  <td className="pr-2 text-left font-semibold">{year}</td>
                  {Array.from({ length: 12 }, (_, index) => {
                    const month = index + 1;
                    const cell = cells.get(`${year}-${month}`);
                    const prior = cells.get(`${year - 1}-${month}`);
                    if (!cell || cell.weekends === 0) return <td key={month} className="rounded-md bg-mist text-slate/35">·</td>;
                    const avg = cell.total / cell.weekends;
                    const t = maxAvg === minAvg ? 0.5 : (avg - minAvg) / (maxAvg - minAvg);
                    const yoy = prior && prior.weekends ? avg / (prior.total / prior.weekends) - 1 : null;
                    const partial = year === heatYears[heatYears.length - 1] && cell.weekends < 3;
                    return (
                      <td key={month} className="rounded-md px-1 py-1.5 tabular" style={heatStyle(t)}>
                        <div className="font-semibold">{formatInt(avg)}</div>
                        <div className="text-[10px] opacity-80">{partial ? "partial" : formatDelta(yoy)}</div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate">Color is the monthly average weekend. The small figure is the change versus the same month last year. December 2026 is one weekend, so it is marked partial.</p>
      </Card>
    </div>
  );
}

function Extreme({ label, weekend }: { label: string; weekend: Weekend | null }) {
  if (!weekend) return null;
  const context = weekend.tags.includes("easter")
    ? "Easter"
    : weekend.tags.includes("kids-blast")
      ? weekend.sunday === "2023-04-16" ? "Kids Blast Launch" : "Kids Blast"
      : weekend.tags.includes("winter-blast")
        ? "Winter Blast"
        : weekend.tags.includes("nursery-only")
          ? "Nursery-only"
          : weekend.tags.includes("kids-fest")
            ? "Kids Fest"
            : weekend.tags.includes("partial")
              ? "Partial count"
              : weekend.events[0] ?? "Regular weekend";
  return (
    <Card>
      <Eyebrow>{label}</Eyebrow>
      <p className="mt-2 tabular text-2xl font-semibold">{formatInt(weekend.total)}</p>
      <p className="text-sm text-slate">
        {formatWeekend(weekend.saturday, weekend.sunday)} · {context}
      </p>
    </Card>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className={`pill rounded-full px-2.5 py-1 font-semibold ${on ? "bg-cobalt text-on-cobalt" : "bg-mist text-slate hover:bg-mist-deep"}`}>
      {children}
    </button>
  );
}

function heatStyle(t: number): { background: string; color: string } {
  const pct = Math.round(Math.min(1, Math.max(0, t)) * 100);
  return {
    background: `color-mix(in srgb, var(--heat-high) ${pct}%, var(--heat-low))`,
    color: t > 0.62 ? "var(--heat-ink-high)" : "var(--heat-ink-low)",
  };
}
