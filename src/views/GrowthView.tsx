import { useMemo, useState } from "react";
import { Card, Eyebrow } from "../components/ui";
import { useApp } from "../context/AppState";
import { buildPlaybook } from "../lib/research";
import { loadPlaybook, savePlaybook, type PlayPriority, type PlayStatus } from "../lib/storage";

export function GrowthView() {
  const { dataset, filters } = useApp();
  const cards = useMemo(() => buildPlaybook(dataset, filters), [dataset, filters]);
  const [progress, setProgress] = useState(() => loadPlaybook());
  const [priorityFilter, setPriorityFilter] = useState<"All" | PlayPriority>("All");
  const [statusFilter, setStatusFilter] = useState<"All" | PlayStatus>("All");

  const update = (id: string, patch: { status?: PlayStatus; priority?: PlayPriority }, fallback: PlayPriority) => {
    setProgress((current) => {
      const previous = current[id] ?? { status: "Not Started" as PlayStatus, priority: fallback };
      const next = { ...current, [id]: { ...previous, ...patch } };
      savePlaybook(next);
      return next;
    });
  };

  const visible = cards.filter((card) => {
    const state = progress[card.id];
    const priority = state?.priority ?? card.defaultPriority;
    const status = state?.status ?? "Not Started";
    if (priorityFilter !== "All" && priority !== priorityFilter) return false;
    if (statusFilter !== "All" && status !== statusFilter) return false;
    return true;
  });
  const inProgress = cards.filter((card) => (progress[card.id]?.status ?? "Not Started") === "In Progress").length;

  return (
    <div className="space-y-4" data-screen="growth">
      <header>
        <Eyebrow>Growth insights</Eyebrow>
        <h2 className="mt-1 font-serif text-3xl text-ink sm:text-4xl">What the numbers suggest we do next</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate">
          Each card pairs a figure computed from the attendance file with a published finding. Status and priority stay in this browser so the team can track the work week to week. {inProgress} in progress.
        </p>
      </header>
      <div className="no-print flex flex-wrap gap-2">
        {(["All", "High", "Medium"] as const).map((item) => (
          <button key={item} type="button" onClick={() => setPriorityFilter(item)} className={`pill rounded-full px-3 py-1 text-xs font-semibold ${priorityFilter === item ? "bg-cobalt text-on-cobalt" : "bg-paper text-slate ring-1 ring-line"}`}>
            {item === "All" ? "All priorities" : item}
          </button>
        ))}
        {(["All", "Not Started", "In Progress", "Completed"] as const).map((item) => (
          <button key={item} type="button" onClick={() => setStatusFilter(item)} className={`pill rounded-full px-3 py-1 text-xs font-semibold ${statusFilter === item ? "bg-cobalt text-on-cobalt" : "bg-paper text-slate ring-1 ring-line"}`}>
            {item === "All" ? "All statuses" : item}
          </button>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {visible.map((card) => {
          const state = progress[card.id] ?? { status: "Not Started" as PlayStatus, priority: card.defaultPriority };
          return (
            <Card key={card.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Eyebrow>{card.pillar}</Eyebrow>
                <div className="flex gap-2">
                  <select
                    aria-label={`${card.title} priority`}
                    value={state.priority}
                    onChange={(event) => update(card.id, { priority: event.target.value as PlayPriority }, card.defaultPriority)}
                    className="rounded-full border border-line bg-paper px-2 py-1 text-xs text-ink"
                  >
                    <option>High</option>
                    <option>Medium</option>
                  </select>
                  <select
                    aria-label={`${card.title} status`}
                    value={state.status}
                    onChange={(event) => update(card.id, { status: event.target.value as PlayStatus }, card.defaultPriority)}
                    className="rounded-full border border-line bg-paper px-2 py-1 text-xs text-ink"
                  >
                    <option>Not Started</option>
                    <option>In Progress</option>
                    <option>Completed</option>
                  </select>
                </div>
              </div>
              <h3 className="mt-2 font-serif text-2xl leading-tight text-ink">{card.title}</h3>
              <div className="mt-3 rounded-xl border-l-4 border-cobalt bg-cobalt/[0.04] px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-cobalt">From SMK’s attendance</p>
                <p className="mt-1 text-sm leading-6 text-ink">{card.signal}</p>
              </div>
              <div className="mt-3 rounded-xl bg-mist px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate">Research</p>
                <p className="mt-1 text-sm leading-6 text-ink">{card.research}</p>
                <p className="mt-2 text-xs leading-5">
                  <a className="font-semibold text-cobalt underline" href={card.sourceUrl} target="_blank" rel="noreferrer">{card.sourceLabel}</a>
                  <span className="text-slate"> · {card.sourceDate}</span>
                </p>
                {card.extraSource ? (
                  <p className="text-xs leading-5">
                    <a className="font-semibold text-cobalt underline" href={card.extraSource.url} target="_blank" rel="noreferrer">{card.extraSource.label}</a>
                    <span className="text-slate"> · {card.extraSource.date}</span>
                  </p>
                ) : null}
              </div>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-6 text-ink">
                {card.actions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ol>
              <p className="mt-3 text-xs leading-5 text-slate">
                <span className="font-semibold text-ink">Watch on this dashboard: </span>
                {card.watch}
              </p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
