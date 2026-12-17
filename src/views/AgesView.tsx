import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTip, SoftFill, axisTick, chartCursor, legendStyle, stroke } from "../components/Charts";
import { Card, Eyebrow } from "../components/ui";
import { useApp } from "../context/AppState";
import { formatWeekend } from "../lib/dates";
import { formatInt } from "../lib/format";
import { applyTrend, lastN, shiftAdjustedKids } from "../lib/metrics";

export function AgesView() {
  const { dataset, filters } = useApp();
  const [adjusted, setAdjusted] = useState(false);
  const trend = useMemo(() => applyTrend(dataset.weekends, filters), [dataset, filters]);
  const service = filters.service;

  const rows = trend.map((weekend) => {
    const adjustedKids = shiftAdjustedKids(weekend);
    const useSlice = service !== "all";
    const slice = useSlice ? weekend.services[service] : null;
    const nursery = useSlice ? slice!.nursery : adjusted ? adjustedKids.nursery : weekend.nursery;
    const prek = useSlice ? slice!.prek : adjusted ? adjustedKids.prek : weekend.prek;
    const elem = useSlice ? slice!.elem : weekend.elem;
    const kids = nursery + prek + elem;
    return {
      sunday: weekend.sunday,
      label: formatWeekend(weekend.saturday, weekend.sunday),
      nursery,
      prek,
      elem,
      earlyShare: kids ? ((nursery + prek) / kids) * 100 : null,
    };
  });

  const recent = lastN(trend, 12);
  const roomLevel = dataset.weekends.filter((weekend) => weekend.sunday >= "2026-08-23" && weekend.threesRooms > 0);
  const roomAvg = roomLevel.reduce((sum, weekend) => sum + weekend.threesRooms, 0) / (roomLevel.length || 1);
  const roomMin = Math.min(...roomLevel.map((weekend) => weekend.threesRooms));
  const roomMax = Math.max(...roomLevel.map((weekend) => weekend.threesRooms));

  const memo = recent.reduce(
    (sum, weekend) => ({
      elevateKids: sum.elevateKids + weekend.memo.elevateKids,
      elevateVolunteers: sum.elevateVolunteers + weekend.memo.elevateVolunteers,
      elevateInTotal: sum.elevateInTotal + (weekend.elevateKids ?? 0) + (weekend.elevateVolunteers ?? 0),
      parents: sum.parents + weekend.memo.parentsOtherAdults,
      guests: sum.guests + (weekend.guests ?? 0),
      awana: sum.awana + weekend.memo.awana,
      special: sum.special + weekend.memo.specialEvent,
      christmas: sum.christmas + weekend.memo.christmasEve,
    }),
    { elevateKids: 0, elevateVolunteers: 0, elevateInTotal: 0, parents: 0, guests: 0, awana: 0, special: 0, christmas: 0 },
  );

  return (
    <div className="space-y-4" data-screen="ages">
      <header>
        <Eyebrow>Age groups and pipeline</Eyebrow>
        <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">Nursery, preschool, and the elementary rooms they grow into</h2>
      </header>
      <Card className="border-gold/40 bg-gold-soft">
        <Eyebrow>Structural shift · August 23, 2026</Eyebrow>
        <h3 className="mt-1 font-serif text-2xl text-ink">The 3’s changed columns. The children did not vanish.</h3>
        <p className="mt-2 text-sm leading-6 text-ink">
          Rooms 111 and 113, the 3-year-olds, moved from Preschool into Nursery starting August 23, 2026. On the {roomLevel.length} weekends that name those rooms, they averaged {roomAvg.toFixed(1)} children (range {roomMin}–{roomMax}). November 15 was filled from Ministry Platform as “3's (MP)” — 36 children — and is included when the adjusted view is on. Nursery’s jump and preschool’s dip after that Sunday are this move. Jesse kept the sheet’s new placement.
        </p>
        <label className="mt-3 flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={adjusted} onChange={(event) => setAdjusted(event.target.checked)} className="accent-cobalt" />
          Plot the 3’s with Preschool (shift-adjusted) so years compare
        </label>
        {service !== "all" ? <p className="mt-2 text-xs text-slate">The adjustment is calculated on the whole weekend. This chart is currently limited to one service, using the sheet’s columns.</p> : null}
      </Card>
      <Card>
        <h3 className="font-serif text-2xl">Children by age</h3>
        <div className="mt-3 h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={32} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={44} tickFormatter={(value: number) => formatInt(value)} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              <Legend wrapperStyle={legendStyle} />
              <Line type="monotone" dataKey="nursery" name="Nursery" stroke={stroke.nursery} dot={false} strokeWidth={2} isAnimationActive={false} />
              <Line type="monotone" dataKey="prek" name="Preschool" stroke={stroke.prek} dot={false} strokeWidth={2} isAnimationActive={false} />
              <Line type="monotone" dataKey="elem" name="Elementary" stroke={stroke.elem} dot={false} strokeWidth={2} isAnimationActive={false} />
              <ReferenceLine x="2026-08-23" stroke={stroke.marker} strokeDasharray="4 4" label={{ value: "3's → Nursery", fill: "var(--chart-marker)", fontSize: 11, position: "insideTopRight" }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <h3 className="font-serif text-2xl">Share of kids</h3>
        <div className="mt-3 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <SoftFill id="age-nursery" color={stroke.nursery} strong />
                <SoftFill id="age-prek" color={stroke.prek} strong />
                <SoftFill id="age-elem" color={stroke.elem} strong />
              </defs>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={32} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={44} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              <Legend wrapperStyle={legendStyle} />
              <Area type="monotone" dataKey="nursery" name="Nursery" stackId="share" stroke={stroke.nursery} fill="url(#age-nursery)" isAnimationActive={false} />
              <Area type="monotone" dataKey="prek" name="Preschool" stackId="share" stroke={stroke.prek} fill="url(#age-prek)" isAnimationActive={false} />
              <Area type="monotone" dataKey="elem" name="Elementary" stackId="share" stroke={stroke.elem} fill="url(#age-elem)" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <Eyebrow>Ministry pipeline</Eyebrow>
        <h3 className="font-serif text-2xl">Early childhood as a share of all kids</h3>
        <p className="mt-1 text-sm leading-6 text-slate">
          Nursery plus preschool, divided by all kids. Moving the 3’s between those two rooms does not change this line. A real slide here is a smaller elementary ministry later.
        </p>
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <SoftFill id="age-early" color={stroke.elem} />
              </defs>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={32} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={44} unit="%" />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              <Area type="monotone" dataKey="earlyShare" name="Early childhood %" stroke={stroke.elem} fill="url(#age-early)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <Eyebrow>Not in the official total</Eyebrow>
        <h3 className="font-serif text-2xl">Memo rows</h3>
        <p className="mt-1 text-sm text-slate">Sums across the last {recent.length} weekends in view. In-grid Elevate ({formatInt(memo.elevateInTotal)}) and guests ({formatInt(memo.guests)}) count in the official total. These memo lines stay out.</p>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <Memo label="Elevate kids kept out" value={memo.elevateKids} />
          <Memo label="Elevate leaders kept out" value={memo.elevateVolunteers} />
          <Memo label="Guests kept out" value={memo.parents} />
          <Memo label="Midweek AWANA" value={memo.awana} />
          <Memo label="Special event" value={memo.special} />
          <Memo label="Christmas Eve kept out" value={memo.christmas} />
        </dl>
      </Card>
    </div>
  );
}

function Memo({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-mist px-3 py-3">
      <dt className="text-xs text-slate">{label}</dt>
      <dd className="tabular text-xl font-semibold">{formatInt(value)}</dd>
    </div>
  );
}
