import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTip, SoftFill, axisTick, chartCursor, legendStyle, stroke } from "../components/Charts";
import { Card, Eyebrow } from "../components/ui";
import { useApp } from "../context/AppState";
import { formatWeekend } from "../lib/dates";
import { deltaClass, formatDelta, formatInt, formatRatio } from "../lib/format";
import { applyRange, applyTrend, average, kidVolunteerRatio, lastN } from "../lib/metrics";
import { extraHeadcount, extraKids, listExtraServices, sliceHeadcount, sliceKids } from "../lib/services";
import { SERVICE_LABELS, type ServiceKey, type Weekend } from "../lib/types";

const KEYS = ["sat5", "sun9", "sun1045"] as const;
const COLORS: Record<ServiceKey, string> = { sat5: stroke.sat5, sun9: stroke.sun9, sun1045: stroke.sun1045, other: stroke.other };

function kids(weekend: Weekend, key: ServiceKey): number {
  return sliceKids(weekend.services[key]);
}
function total(weekend: Weekend, key: ServiceKey): number {
  return sliceHeadcount(weekend.services[key]);
}

export function ServicesView() {
  const { dataset, filters } = useApp();
  const trend = useMemo(() => applyTrend(dataset.weekends, filters), [dataset, filters]);
  const ranged = useMemo(() => applyRange(dataset.weekends, filters), [dataset, filters]);
  const holidayWeekends = useMemo(
    () => [...ranged].reverse().filter((weekend) => listExtraServices(weekend).length > 0),
    [ranged],
  );
  const recent = lastN(trend, 12);
  const priorYear = recent.at(-1)?.year;
  const prior = trend.filter((weekend) => weekend.year === (priorYear ?? 0) - 1 && recent.some((item) => item.weekOfYear === weekend.weekOfYear));

  const rows = trend.map((weekend) => {
    const point: Record<string, string | number> = {
      label: formatWeekend(weekend.saturday, weekend.sunday),
      sunday: weekend.sunday,
    };
    for (const key of KEYS) {
      point[key] = kids(weekend, key);
      point[`${key}Total`] = total(weekend, key);
    }
    point.other = kids(weekend, "other");
    point.otherTotal = total(weekend, "other");
    return point;
  });

  const summary = KEYS.map((key) => {
    const nowKids = average(recent, "kids", key) ?? 0;
    const thenKids = average(prior, "kids", key);
    const nowVol = recent.reduce((sum, weekend) => sum + weekend.services[key].volunteer, 0);
    const nowKidSum = recent.reduce((sum, weekend) => sum + kids(weekend, key), 0);
    const staff = recent.reduce((sum, weekend) => sum + weekend.services[key].staff, 0);
    const guests = recent.reduce((sum, weekend) => sum + (weekend.services[key].guests ?? 0), 0);
    return {
      key,
      nowKids,
      delta: thenKids ? nowKids / thenKids - 1 : null,
      ratio: kidVolunteerRatio(nowKidSum, nowVol),
      volunteer: recent.length ? nowVol / recent.length : 0,
      staff: recent.length ? staff / recent.length : 0,
      guests: recent.length ? guests / recent.length : 0,
      share: 0,
    };
  });
  const shareBase = summary.reduce((sum, row) => sum + row.nowKids, 0);
  for (const row of summary) row.share = shareBase ? row.nowKids / shareBase : 0;
  const heaviest = [...summary].sort((a, b) => b.nowKids - a.nowKids)[0];
  const held = [...summary].sort((a, b) => (b.delta ?? -999) - (a.delta ?? -999))[0];
  const dropped = [...summary].sort((a, b) => (a.delta ?? 999) - (b.delta ?? 999))[0];

  return (
    <div className="space-y-4" data-screen="services">
      <header>
        <Eyebrow>Services and capacity</Eyebrow>
        <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">Three hours, one ministry</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate">
          Saturday 5:00, Sunday 9:00, and Sunday 10:45. Easter and a few holiday weekends replaced those Sunday hours with the times on the sheet, such as 8:00, 9:30, and 11:00 AM. Those counts stay in the official total and are listed by name below. A zero at 9:00 or 10:45 means that regular hour was not held.
        </p>
      </header>
      {holidayWeekends.length ? (
        <Card>
          <Eyebrow>Holiday and special hours</Eyebrow>
          <h3 className="mt-1 font-serif text-2xl">The service times that actually ran</h3>
          <p className="mt-1 text-sm leading-6 text-slate">
            Open a weekend here to see each named hour. Easter Sunday is the usual case: 8:00, 9:30, and 11:00 AM instead of 9:00 and 10:45.
          </p>
          <div className="mt-3 max-h-80 overflow-auto" data-holiday-services>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="table-head text-xs uppercase tracking-wide text-slate">
                <tr>
                  <th className="py-2 font-medium">Weekend</th>
                  <th className="py-2 font-medium">Service</th>
                  <th className="py-2 text-right font-medium">Kids</th>
                  <th className="py-2 text-right font-medium">Elem</th>
                  <th className="py-2 text-right font-medium">PreK</th>
                  <th className="py-2 text-right font-medium">Nursery</th>
                  <th className="py-2 text-right font-medium">Vol</th>
                  <th className="py-2 text-right font-medium">Staff</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {holidayWeekends.map((weekend) => {
                  const extras = listExtraServices(weekend);
                  const closed = sliceHeadcount(weekend.services.sun9) === 0 && sliceHeadcount(weekend.services.sun1045) === 0;
                  return extras.map((service, index) => (
                    <tr key={`${weekend.sunday}-${service.name}`} className="data-row border-t border-line tabular">
                      <td className="py-2 pr-3 font-medium">
                        {index === 0 ? (
                          <>
                            {formatWeekend(weekend.saturday, weekend.sunday)}
                            {closed ? <span className="mt-0.5 block text-[11px] font-normal text-slate">9:00 and 10:45 not held</span> : null}
                          </>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 font-semibold text-cobalt">{service.name}</td>
                      <td className="py-2 text-right">{formatInt(extraKids(service))}</td>
                      <td className="py-2 text-right">{formatInt(service.elem)}</td>
                      <td className="py-2 text-right">{formatInt(service.prek)}</td>
                      <td className="py-2 text-right">{formatInt(service.nursery)}</td>
                      <td className="py-2 text-right">{formatInt(service.volunteer)}</td>
                      <td className="py-2 text-right">{formatInt(service.staff)}</td>
                      <td className="py-2 text-right">{formatInt(extraHeadcount(service))}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
      {heaviest && held && dropped ? (
        <Card className="border-cobalt/20 bg-cobalt/[0.03]">
          <Eyebrow>Service balance</Eyebrow>
          <p className="mt-2 text-sm leading-6 text-ink">
            Over the last {recent.length} weekends in view, <strong>{SERVICE_LABELS[heaviest.key]}</strong> is carrying the most children ({formatInt(heaviest.share * 100)}% of the three regular hours, about {formatInt(heaviest.nowKids)} a week). Against the same weeks last year, <strong>{SERVICE_LABELS[dropped.key]}</strong> has moved the most ({formatDelta(dropped.delta)}) and <strong>{SERVICE_LABELS[held.key]}</strong> has moved the least ({formatDelta(held.delta)}).
          </p>
        </Card>
      ) : null}
      <Card>
        <h3 className="font-serif text-2xl">Kids by service</h3>
        <div className="mt-3 h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs>
                {KEYS.map((key) => (
                  <SoftFill key={key} id={`svc-${key}`} color={COLORS[key]} strong />
                ))}
                <SoftFill id="svc-other" color={COLORS.other} strong />
              </defs>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={32} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={44} tickFormatter={(value: number) => formatInt(value)} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              <Legend wrapperStyle={legendStyle} />
              {KEYS.map((key) => (
                <Area key={key} type="monotone" dataKey={key} name={SERVICE_LABELS[key]} stackId="kids" stroke={COLORS[key]} fill={`url(#svc-${key})`} isAnimationActive={false} />
              ))}
              {rows.some((row) => Number(row.other) > 0) ? (
                <Area type="monotone" dataKey="other" name="Holiday / other hours" stackId="kids" stroke={COLORS.other} fill="url(#svc-other)" isAnimationActive={false} />
              ) : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <h3 className="font-serif text-2xl">Service totals over time</h3>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={32} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={44} tickFormatter={(value: number) => formatInt(value)} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              <Legend wrapperStyle={legendStyle} />
              {KEYS.map((key) => (
                <Line key={key} type="monotone" dataKey={`${key}Total`} name={SERVICE_LABELS[key]} stroke={COLORS[key]} dot={false} strokeWidth={2} isAnimationActive={false} />
              ))}
              {rows.some((row) => Number(row.other) > 0) ? (
                <Line type="monotone" dataKey="otherTotal" name="Holiday / other hours" stroke={COLORS.other} dot={false} strokeWidth={2} isAnimationActive={false} />
              ) : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <h3 className="font-serif text-2xl">Who is in the room</h3>
        <p className="text-sm text-slate">Averages for the last {recent.length} weekends in this view. Ratio is kids per volunteer in that hour.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate">
              <tr>
                <th className="py-2 font-medium">Service</th>
                <th className="py-2 text-right font-medium">Share of kids</th>
                <th className="py-2 text-right font-medium">Kids / week</th>
                <th className="py-2 text-right font-medium">Vs last year</th>
                <th className="py-2 text-right font-medium">Volunteers</th>
                <th className="py-2 text-right font-medium">Staff present</th>
                <th className="py-2 text-right font-medium">Guests</th>
                <th className="py-2 text-right font-medium">Kids / volunteer</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.key} className="data-row border-t border-line tabular">
                  <td className="py-2 font-medium">{SERVICE_LABELS[row.key]}</td>
                  <td className="py-2 text-right">{formatInt(row.share * 100)}%</td>
                  <td className="py-2 text-right">{formatInt(row.nowKids)}</td>
                  <td className={`py-2 text-right ${deltaClass(row.delta)}`}>{formatDelta(row.delta)}</td>
                  <td className="py-2 text-right">{formatInt(row.volunteer)}</td>
                  <td className="py-2 text-right">{formatInt(row.staff)}</td>
                  <td className="py-2 text-right">{formatInt(row.guests)}</td>
                  <td className="py-2 text-right">{formatRatio(row.ratio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate">Staff here is the number of staff marked present on the weekend sheet, not the count of paid positions on the church staff.</p>
      </Card>
    </div>
  );
}
