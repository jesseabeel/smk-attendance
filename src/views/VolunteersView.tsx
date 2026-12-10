import { useMemo, useState } from "react";
import { CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTip, axisTick, chartCursor, legendStyle, stroke } from "../components/Charts";
import { Card, Eyebrow } from "../components/ui";
import { useApp } from "../context/AppState";
import { formatWeekend } from "../lib/dates";
import { formatInt, formatRatio, toneClass } from "../lib/format";
import { ageRatios, applyTrend, lastN } from "../lib/metrics";
import type { ServiceKey, Weekend } from "../lib/types";

const ROTATIONS = [
  { id: "weekly", label: "Every week", factor: 1 },
  { id: "two-on", label: "2-on / 1-off", factor: 1.5 },
  { id: "biweekly", label: "Biweekly", factor: 2 },
] as const;

export function VolunteersView() {
  const { dataset, filters } = useApp();
  const [growth, setGrowth] = useState(10);
  const [rotation, setRotation] = useState<(typeof ROTATIONS)[number]["id"]>("two-on");
  const [buffer, setBuffer] = useState(22);
  const trend = useMemo(() => applyTrend(dataset.weekends, filters), [dataset, filters]);
  const recent = lastN(trend, 8);
  const service = filters.service;
  const ages = ageRatios(recent, service);
  const keys: ServiceKey[] = service === "all" ? ["sat5", "sun9", "sun1045", "other"] : [service];

  const chart = trend.map((weekend) => {
    const ratio = (kids: number, vols: number) => (vols > 0 ? Math.round((kids / vols) * 10) / 10 : null);
    const sum = (pick: (weekend: Weekend, key: ServiceKey) => number) => keys.reduce((total, key) => total + pick(weekend, key), 0);
    return {
      sunday: weekend.sunday,
      label: formatWeekend(weekend.saturday, weekend.sunday),
      overall: ratio(sum((item, key) => item.services[key].elem + item.services[key].prek + item.services[key].nursery), sum((item, key) => item.services[key].volunteer)),
      nursery: ratio(sum((item, key) => item.services[key].nursery), sum((item, key) => item.services[key].volNursery)),
      prek: ratio(sum((item, key) => item.services[key].prek), sum((item, key) => item.services[key].volPrek)),
      elem: ratio(sum((item, key) => item.services[key].elem), sum((item, key) => item.services[key].volElem)),
    };
  });

  const checkin = recent.reduce((sum, weekend) => sum + keys.reduce((inner, key) => inner + weekend.services[key].volCheckin, 0), 0) / (recent.length || 1);
  const factor = ROTATIONS.find((item) => item.id === rotation)?.factor ?? 1.5;
  const plans = [
    { label: "Nursery", kids: ages[0]?.kids ?? 0, weeks: recent.length, ratio: 3, band: "1:2–3 infants · 1:3–4 toddlers", currentVol: ages[0]?.volunteers ?? 0 },
    { label: "Preschool", kids: ages[1]?.kids ?? 0, weeks: recent.length, ratio: 5, band: "1:5–6", currentVol: ages[1]?.volunteers ?? 0 },
    { label: "Elementary", kids: ages[2]?.kids ?? 0, weeks: recent.length, ratio: 8, band: "1:8–10", currentVol: ages[2]?.volunteers ?? 0 },
  ].map((row) => {
    const weeklyKids = row.weeks ? row.kids / row.weeks : 0;
    const projected = weeklyKids * (1 + growth / 100);
    const floor = projected / row.ratio;
    const scheduled = floor * (1 + buffer / 100);
    const roster = Math.ceil(scheduled * factor);
    const currentWeekly = row.weeks ? row.currentVol / row.weeks : 0;
    const currentRoster = Math.round(currentWeekly * factor);
    return { ...row, weeklyKids, projected, floor, scheduled, roster, currentWeekly, currentRoster, gap: roster - currentRoster };
  });
  const rosterSum = plans.reduce((sum, row) => sum + row.roster, 0);
  const leaders = Math.ceil(rosterSum / 6);

  return (
    <div className="space-y-4" data-screen="volunteers">
      <header>
        <Eyebrow>Volunteer and staffing health</Eyebrow>
        <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">Build the bench before the room grows</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate">
          Classroom ratios use volunteers recorded in that age group. Check-in and Ministry Platform estimates that were not assigned to a room sit outside the age lines. Benchmarks: nursery birth–1 at 1:2–3, toddlers 1:3–4, preschool 1:5–6, elementary 1:8–10.
        </p>
      </header>
      <div className="grid gap-3 md:grid-cols-3">
        {ages.map((age) => (
          <Card key={age.label}>
            <Eyebrow>{age.label}</Eyebrow>
            <div className="mt-2 flex items-center gap-2">
              <p className="tabular text-3xl font-semibold">{formatRatio(age.ratio)}</p>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${toneClass(age.tone)}`}>
                {age.tone === "deep" ? "Richer than benchmark" : age.tone === "good" ? "Inside benchmark" : age.tone === "watch" ? "Watch" : "Thin"}
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate">
              Last {recent.length} weekends · benchmark {age.band[0]}–{age.band[1]} kids per volunteer. {formatInt(age.kids)} kids, {formatInt(age.volunteers)} classroom volunteer-slots.
            </p>
          </Card>
        ))}
      </div>
      <Card>
        <h3 className="font-serif text-2xl">Kids per volunteer</h3>
        <div className="mt-3 h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={stroke.grid} strokeDasharray="3 8" vertical={false} />
              <XAxis dataKey="sunday" tick={axisTick} minTickGap={32} tickFormatter={(value: string) => value.slice(2, 7)} />
              <YAxis tick={axisTick} width={36} domain={[0, 12]} />
              <Tooltip content={<ChartTip />} cursor={chartCursor} />
              <Legend wrapperStyle={legendStyle} />
              <ReferenceLine y={3} stroke={stroke.nursery} strokeDasharray="3 3" />
              <ReferenceLine y={6} stroke={stroke.prek} strokeDasharray="3 3" />
              <ReferenceLine y={10} stroke={stroke.elem} strokeDasharray="3 3" />
              <Line type="monotone" dataKey="overall" name="All volunteers" stroke={stroke.ink} dot={false} strokeWidth={2} isAnimationActive={false} />
              <Line type="monotone" dataKey="nursery" name="Nursery rooms" stroke={stroke.nursery} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="prek" name="Preschool rooms" stroke={stroke.prek} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="elem" name="Elementary rooms" stroke={stroke.elem} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate">Dashed guides sit at 3, 6, and 10 — the upper edges of the nursery blend, preschool, and elementary bands. A line above its guide is thinner than the benchmark.</p>
      </Card>
      <Card>
        <Eyebrow>Capacity planner</Eyebrow>
        <h3 className="font-serif text-2xl">How many people to recruit ahead of growth</h3>
        <p className="mt-1 text-sm leading-6 text-slate">
          Floor volunteers are projected kids divided by the safer end of the benchmark (nursery 1:3, preschool 1:5, elementary 1:8). The absence buffer schedules extra people so a no-show does not break the ratio. The roster multiplies that Sunday team by the rotation. Today’s roster estimate assumes the current weekly team is already on that same rotation.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <label className="text-sm">
            <span className="font-medium">Kid growth target · {growth}%</span>
            <input type="range" min={0} max={30} value={growth} onChange={(event) => setGrowth(Number(event.target.value))} className="mt-2 w-full accent-cobalt" />
          </label>
          <div>
            <p className="text-sm font-medium">Rotation</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ROTATIONS.map((item) => (
                <button key={item.id} type="button" onClick={() => setRotation(item.id)} className={`pill rounded-full px-3 py-1 text-xs font-semibold ${rotation === item.id ? "bg-cobalt text-on-cobalt" : "bg-mist text-slate hover:bg-mist-deep"}`}>
                  {item.label} · {item.factor.toFixed(1)}×
                </button>
              ))}
            </div>
          </div>
          <label className="text-sm">
            <span className="font-medium">Absence buffer · {buffer}%</span>
            <input type="range" min={20} max={25} value={buffer} onChange={(event) => setBuffer(Number(event.target.value))} className="mt-2 w-full accent-cobalt" />
          </label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate">
              <tr>
                <th className="py-2 font-medium">Room</th>
                <th className="py-2 text-right font-medium">Kids now</th>
                <th className="py-2 text-right font-medium">Projected</th>
                <th className="py-2 text-right font-medium">Sunday floor</th>
                <th className="py-2 text-right font-medium">With buffer</th>
                <th className="py-2 text-right font-medium">Roster needed</th>
                <th className="py-2 text-right font-medium">Roster now</th>
                <th className="py-2 text-right font-medium">To recruit</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((row) => (
                <tr key={row.label} className="data-row border-t border-line tabular">
                  <td className="py-2">
                    <div className="font-medium">{row.label}</div>
                    <div className="text-xs text-slate">{row.band}</div>
                  </td>
                  <td className="py-2 text-right">{formatInt(row.weeklyKids)}</td>
                  <td className="py-2 text-right">{formatInt(row.projected)}</td>
                  <td className="py-2 text-right">{formatRatio(row.floor)}</td>
                  <td className="py-2 text-right">{formatRatio(row.scheduled)}</td>
                  <td className="py-2 text-right font-semibold">{formatInt(row.roster)}</td>
                  <td className="py-2 text-right">{formatInt(row.currentRoster)}</td>
                  <td className={`py-2 text-right font-semibold ${row.gap > 0 ? "text-coral" : "text-emerald"}`}>
                    {row.gap > 0 ? formatInt(row.gap) : `Ahead ${formatInt(Math.abs(row.gap))}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-ink">
          Team leaders to name at 1 per 6 volunteers (inside the 1:5–8 band): <span className="tabular font-semibold">{formatInt(leaders)}</span>. Check-in is separate and has averaged <span className="tabular font-semibold">{formatInt(checkin)}</span> people a weekend in this window — keep recruiting them on top of the classroom roster. A paid staff benchmark of 1 per 20–30 active volunteers would imply about <span className="tabular font-semibold">{formatInt(Math.ceil(rosterSum / 25))}</span> ministry staff for this roster. The sheet’s Staff column is who was present last Sunday, not that paid roster.
        </p>
        <p className="mt-2 text-xs leading-6 text-slate">
          Ratios from Nick Blevins (March 2026) and the Lifeway Kids recruitment piece (June 26, 2026). Rotation and appreciation ideas also sit in Awana’s December 20, 2023 note on retaining leaders.{" "}
          <a className="text-cobalt underline" href="https://nickblevins.com/staff-volunteer-ratios/" target="_blank" rel="noreferrer">Blevins</a>
          {" · "}
          <a className="text-cobalt underline" href="https://kidsministry.lifeway.com/2026/06/26/how-to-make-volunteer-recruitment-training-and-retention-fun-in-kids-ministry/" target="_blank" rel="noreferrer">Lifeway Kids</a>
          {" · "}
          <a className="text-cobalt underline" href="https://www.awana.org/2023/12/20/retain-volunteer-leaders-with-these-21-ideas/" target="_blank" rel="noreferrer">Awana</a>
        </p>
      </Card>
    </div>
  );
}
