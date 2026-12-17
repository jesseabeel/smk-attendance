import { useMemo, useState } from "react";
import { Card, Eyebrow } from "../components/ui";
import { useApp } from "../context/AppState";
import { formatLongDate, formatWeekend } from "../lib/dates";
import { formatInt, formatRatio } from "../lib/format";
import { applyRange, kidVolunteerRatio } from "../lib/metrics";
import { listExtraServices, sliceHeadcount } from "../lib/services";
import { SERVICE_LABELS, type Anomaly, type Weekend } from "../lib/types";

type SortKey = "sunday" | "total" | "kids" | "elem" | "prek" | "nursery" | "volunteer" | "staff";

export function ExplorerView({ anomalies }: { anomalies: boolean }) {
  const { dataset, filters } = useApp();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("sunday");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<Weekend | null>(null);
  const [category, setCategory] = useState("All");
  const [notesOpen, setNotesOpen] = useState(false);

  const rows = useMemo(() => {
    const ranged = applyRange(dataset.weekends, filters).filter((weekend) => (filters.excludeOutliers ? !weekend.outlier : true));
    const q = query.trim().toLowerCase();
    const filtered = q
      ? ranged.filter((weekend) =>
          [weekend.sunday, weekend.saturday, ...weekend.events, ...weekend.tags, ...weekend.notes, ...weekend.sourceFiles, ...weekend.otherServiceNames, ...listExtraServices(weekend).map((service) => service.name)]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : ranged;
    const sorted = [...filtered].sort((a, b) => {
      const av = a[sort];
      const bv = b[sort];
      if (av === bv) return 0;
      const order = av > bv ? 1 : -1;
      return direction === "asc" ? order : -order;
    });
    return sorted;
  }, [dataset, filters, query, sort, direction]);

  const open = dataset.anomalies.filter((anomaly) => anomaly.category === "Unexplained" || anomaly.status === "Ask staff");
  const counts = {
    explained: dataset.anomalies.filter((anomaly) => anomaly.category === "Explained").length,
    corrected: dataset.anomalies.filter((anomaly) => anomaly.category === "Error: corrected").length,
    filled: dataset.anomalies.filter((anomaly) => anomaly.category === "Filled from MP").length,
    open: open.length,
  };
  const year = filters.year;
  const anomaliesShown = dataset.anomalies.filter((anomaly) => {
    if (category !== "All" && anomaly.category !== category) return false;
    if (year !== "all" && anomaly.date && !anomaly.date.startsWith(String(year))) return false;
    if (!query.trim()) return true;
    return `${anomaly.detail} ${anomaly.why} ${anomaly.period} ${anomaly.sourceFile}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  if (anomalies) {
    return (
      <div className="space-y-4" data-screen="anomalies">
        <header>
          <Eyebrow>Data quality</Eyebrow>
          <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">154 audited flags</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate">
            Room counts are the source of truth. Where a file’s own total disagreed with its rooms, the master kept the rooms and recorded the correction. Nothing on SharePoint was edited.
          </p>
        </header>
        <div className="grid gap-3 sm:grid-cols-4">
          <Pill label="Explained" value={counts.explained} />
          <Pill label="Corrected" value={counts.corrected} />
          <Pill label="Filled from Ministry Platform" value={counts.filled} />
          <Pill label="Open / ask staff" value={counts.open} emphasis />
        </div>
        <Card className="border-amber/40">
          <Eyebrow>Still open</Eyebrow>
          <div className="mt-3 space-y-3">
            {open.map((anomaly) => (
              <article key={anomaly.id} className="rounded-xl border border-gold/30 bg-gold-soft px-3 py-3">
                <p className="text-sm font-semibold text-ink">
                  #{anomaly.id} · {anomaly.date ? formatLongDate(anomaly.date) : anomaly.period || "No single date"} · {anomaly.type}
                </p>
                <p className="mt-1 text-sm leading-6 text-ink">{anomaly.detail}</p>
                <p className="mt-1 text-sm leading-6 text-slate">{anomaly.why}</p>
              </article>
            ))}
          </div>
        </Card>
        <Card>
          <div className="flex flex-wrap gap-2">
            {["All", "Explained", "Error: corrected", "Filled from MP", "Unexplained"].map((item) => (
              <button key={item} type="button" onClick={() => setCategory(item)} className={`pill rounded-full px-3 py-1 text-xs font-semibold ${category === item ? "bg-cobalt text-on-cobalt" : "bg-mist text-slate hover:bg-mist-deep"}`}>
                {item === "Error: corrected" ? "Corrected" : item === "Unexplained" ? "Open" : item}
              </button>
            ))}
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" className="ml-auto rounded-full border border-line bg-paper px-3 py-1 text-sm text-ink" />
          </div>
          <div className="mt-3 max-h-[520px] overflow-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="table-head text-xs uppercase tracking-wide text-slate">
                <tr>
                  <th className="py-2 font-medium">#</th>
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="px-2 py-2 text-right font-medium">Value</th>
                  <th className="px-2 py-2 font-medium">Why</th>
                </tr>
              </thead>
              <tbody>
                {anomaliesShown.map((anomaly) => (
                  <AnomalyRow key={anomaly.id} anomaly={anomaly} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <button type="button" onClick={() => setNotesOpen((open) => !open)} className="font-serif text-2xl text-ink">
            Workbook notes {notesOpen ? "–" : "+"}
          </button>
          {notesOpen ? (
            <div className="mt-3 max-h-96 space-y-2 overflow-auto text-sm leading-6 text-slate">
              {dataset.notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate">Structural notes from the workbook, including the 3’s move, July 4 closures, Ministry Platform fills, and the December 5–6, 2026 sheet.</p>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-screen="explorer">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Weekend explorer</Eyebrow>
          <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">Every counted weekend</h2>
        </div>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search date, event, file" className="rounded-full border border-line bg-paper px-3 py-2 text-sm text-ink" />
      </header>
      <Card className="overflow-hidden p-0">
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="table-head text-xs uppercase tracking-wide text-slate">
              <tr>
                {([
                  ["sunday", "Weekend"],
                  ["total", "Total"],
                  ["kids", "Kids"],
                  ["elem", "Elem"],
                  ["prek", "PreK"],
                  ["nursery", "Nursery"],
                  ["volunteer", "Volunteers"],
                  ["staff", "Staff"],
                ] as [SortKey, string][]).map(([key, label]) => (
                  <th key={key} className="px-3 py-2 font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        if (sort === key) setDirection(direction === "asc" ? "desc" : "asc");
                        else {
                          setSort(key);
                          setDirection(key === "sunday" ? "desc" : "desc");
                        }
                      }}
                    >
                      {label}
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2 font-medium">Context</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((weekend) => (
                <tr key={weekend.sunday} className="data-row cursor-pointer border-t border-line tabular" onClick={() => setSelected(weekend)}>
                  <td className="px-3 py-2 font-medium">{formatWeekend(weekend.saturday, weekend.sunday)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.total)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.kids)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.elem)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.prek)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.nursery)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.volunteer)}</td>
                  <td className="px-3 py-2">{formatInt(weekend.staff)}</td>
                  <td className="px-3 py-2 text-xs text-slate">{contextLabel(weekend)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {selected ? <Drawer weekend={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}

function Pill({ label, value, emphasis = false }: { label: string; value: number; emphasis?: boolean }) {
  return (
    <Card className={emphasis ? "border-gold/50 bg-gold-soft" : ""}>
      <Eyebrow>{label}</Eyebrow>
      <p className="tabular mt-2 text-3xl font-semibold">{formatInt(value)}</p>
    </Card>
  );
}

interface ServiceRow {
  key: string;
  label: string;
  kids: number;
  volunteer: number;
  staff: number;
  total: number;
  elem: number;
  prek: number;
  nursery: number;
  guests: number;
}

function serviceRow(
  key: string,
  label: string,
  elem: number,
  prek: number,
  nursery: number,
  volunteer: number,
  staff: number,
  guests = 0,
): ServiceRow {
  return {
    key,
    label,
    elem,
    prek,
    nursery,
    volunteer,
    staff,
    guests,
    kids: elem + prek + nursery,
    total: elem + prek + nursery + volunteer + staff + guests,
  };
}

function ServiceLine({ row, emphasis = false, markClosed = false }: { row: ServiceRow; emphasis?: boolean; markClosed?: boolean }) {
  return (
    <tr className={`border-t border-line tabular ${emphasis ? "bg-cobalt/[0.04]" : ""}`}>
      <td className="py-1.5">
        <span className={emphasis ? "font-semibold text-cobalt" : ""}>{row.label}</span>
        {row.total > 0 ? <span className="mt-0.5 block text-[11px] text-slate">Elem {formatInt(row.elem)} · PreK {formatInt(row.prek)} · Nursery {formatInt(row.nursery)}{row.guests ? ` · Guests ${formatInt(row.guests)}` : ""}</span> : null}
      </td>
      <td className="py-1.5 text-right">{formatInt(row.kids)}</td>
      <td className="py-1.5 text-right">{formatInt(row.volunteer)}</td>
      <td className="py-1.5 text-right">{formatInt(row.staff)}</td>
      <td className="py-1.5 text-right">{row.total > 0 ? formatInt(row.total) : <span className="text-slate">{markClosed ? "0 · not held" : "0"}</span>}</td>
    </tr>
  );
}

function formatAnomalyValue(value: number | null): string {
  if (value == null) return "—";
  if (Number.isInteger(value)) return formatInt(value);
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function AnomalyRow({ anomaly }: { anomaly: Anomaly }) {
  return (
    <tr className="data-row border-t border-line align-top">
      <td className="py-2 pr-2 tabular">{anomaly.id}</td>
      <td className="whitespace-nowrap px-2 py-2 tabular">{anomaly.date ?? anomaly.period}</td>
      <td className="px-2 py-2">{anomaly.category}</td>
      <td className="whitespace-nowrap px-2 py-2">{anomaly.status}</td>
      <td className="px-2 py-2 text-right tabular">{formatAnomalyValue(anomaly.value)}</td>
      <td className="px-2 py-2 text-slate">{anomaly.why}</td>
    </tr>
  );
}

function contextLabel(weekend: Weekend): string {
  const extras = listExtraServices(weekend);
  const tags = weekend.tags.filter((tag) => tag !== "threes-in-nursery");
  if (extras.length === 0) return tags.join(", ") || "—";
  const names = extras.map((service) => service.name).join(", ");
  return tags.length ? `${tags.join(", ")} · ${names}` : names;
}

function Drawer({ weekend, onClose }: { weekend: Weekend; onClose: () => void }) {
  const ratio = kidVolunteerRatio(weekend.kids, weekend.volunteer);
  const extras = listExtraServices(weekend);
  const regular = (["sat5", "sun9", "sun1045"] as const).map((key) => {
    const slice = weekend.services[key];
    return serviceRow(key, SERVICE_LABELS[key], slice.elem, slice.prek, slice.nursery, slice.volunteer, slice.staff, slice.guests ?? 0);
  });
  const holiday = extras.map((service) => serviceRow(service.name, service.name, service.elem, service.prek, service.nursery, service.volunteer, service.staff, service.guests ?? 0));
  const other = weekend.services.other;
  const rolledUp = extras.length === 0 && sliceHeadcount(other) > 0;
  const holidaySunday = extras.length > 0 && sliceHeadcount(weekend.services.sun9) === 0 && sliceHeadcount(weekend.services.sun1045) === 0;
  return (
    <div className="drawer-backdrop no-print fixed inset-0 z-40 flex justify-end bg-scrim">
      <button type="button" className="flex-1 cursor-default" aria-label="Close weekend detail" onClick={onClose} />
      <aside className="drawer-sheet h-full w-full max-w-lg overflow-y-auto border-l border-line bg-alabaster p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Eyebrow>Weekend detail</Eyebrow>
            <h3 className="font-serif text-3xl text-ink">{formatWeekend(weekend.saturday, weekend.sunday)}</h3>
          </div>
          <button type="button" onClick={onClose} className="tool-btn text-sm text-slate">Close</button>
        </div>
        <p className="mt-3 tabular text-4xl font-semibold">{formatInt(weekend.total)}</p>
        <p className="text-sm text-slate">{formatRatio(ratio)} kids per volunteer · {weekend.tags.join(" · ") || "Regular weekend"}</p>
        {holidaySunday ? (
          <p className="mt-3 rounded-xl bg-cobalt/5 px-3 py-2 text-sm leading-6 text-ink" data-holiday-services>
            Sunday 9:00 AM and Sunday 10:45 AM were not held. This weekend used {extras.map((service) => service.name).join(", ")}.
          </p>
        ) : null}
        <table className="mt-4 w-full text-sm" data-service-breakdown>
          <thead className="text-xs uppercase tracking-wide text-slate">
            <tr>
              <th className="py-1 text-left font-medium">Service</th>
              <th className="py-1 text-right font-medium">Kids</th>
              <th className="py-1 text-right font-medium">Vol</th>
              <th className="py-1 text-right font-medium">Staff</th>
              <th className="py-1 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {regular.map((row) => (
              <ServiceLine key={row.key} row={row} markClosed={holidaySunday && row.total === 0} />
            ))}
            {holiday.map((row) => (
              <ServiceLine key={row.key} row={row} emphasis />
            ))}
            {rolledUp ? (
              <ServiceLine
                row={serviceRow("other", weekend.otherServiceNames.join(", ") || SERVICE_LABELS.other, other.elem, other.prek, other.nursery, other.volunteer, other.staff, other.guests ?? 0)}
                emphasis
              />
            ) : null}
            <tr className="border-t border-line tabular">
              <td className="py-1.5">Elementary / PreK / Nursery</td>
              <td className="py-1.5 text-right" colSpan={4}>{formatInt(weekend.elem)} / {formatInt(weekend.prek)} / {formatInt(weekend.nursery)}</td>
            </tr>
          </tbody>
        </table>
        {(weekend.notSplit?.guests ?? 0) > 0 ? (
          <p className="mt-3 text-sm text-ink">Other / not split: Guests {formatInt(weekend.notSplit?.guests ?? 0)}, counted in this total, not in a service hour.</p>
        ) : null}
        {(weekend.elevateKids ?? 0) + (weekend.elevateVolunteers ?? 0) > 0 ? (
          <p className="mt-3 text-sm text-ink">
            Elevate {formatInt(weekend.elevateKids ?? 0)} kids and {formatInt(weekend.elevateVolunteers ?? 0)} leaders, counted in this total, not in kids per volunteer.
          </p>
        ) : null}
        {weekend.threes > 0 ? <p className="mt-3 text-sm text-ink">3’s in rooms 111/113 or labeled 3’s: {formatInt(weekend.threes)}{weekend.sunday >= "2026-08-23" ? " · counted in Nursery" : " · counted in Preschool"}</p> : null}
        <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Memo, not in the total</h4>
        <p className="mt-1 text-sm tabular">
          Elevate kids {formatInt(weekend.memo.elevateKids)} · Elevate volunteers {formatInt(weekend.memo.elevateVolunteers)} · Parents {formatInt(weekend.memo.parentsOtherAdults)} · AWANA {formatInt(weekend.memo.awana)} · Special {formatInt(weekend.memo.specialEvent)} · Christmas Eve kept out {formatInt(weekend.memo.christmasEve)}
        </p>
        {weekend.notes.length ? (
          <>
            <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Notes</h4>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-ink">
              {weekend.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </>
        ) : null}
        <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Source</h4>
        <ul className="mt-1 text-sm text-ink">
          {weekend.sourceFiles.map((file) => (
            <li key={file}>{file}</li>
          ))}
        </ul>
        {weekend.fillMethods.length ? <p className="mt-2 text-xs text-slate">{weekend.fillMethods.join(" · ")}</p> : null}
      </aside>
    </div>
  );
}
