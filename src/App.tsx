import { useEffect } from "react";
import { Download, Printer, Upload } from "lucide-react";
import { AskBar } from "./components/AskBar";
import { Filters } from "./components/Filters";
import { UpdateData } from "./components/UpdateData";
import { useApp, type ViewId } from "./context/AppState";
import { formatWeekend } from "./lib/dates";
import { csvEscape, downloadFile } from "./lib/format";
import { applyTrend } from "./lib/metrics";
import { METRIC_LABELS, SERVICE_LABELS } from "./lib/types";
import { AgesView } from "./views/AgesView";
import { ExplorerView } from "./views/ExplorerView";
import { GrowthView } from "./views/GrowthView";
import { Overview } from "./views/Overview";
import { ServicesView } from "./views/ServicesView";
import { VolunteersView } from "./views/VolunteersView";

const NAV: { id: ViewId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "services", label: "Services" },
  { id: "ages", label: "Age groups" },
  { id: "volunteers", label: "Volunteers" },
  { id: "growth", label: "Growth" },
  { id: "explorer", label: "Weekends" },
  { id: "anomalies", label: "Anomalies" },
];

export function App() {
  const { dataset, custom, filters, view, setView, updateOpen, setUpdateOpen } = useApp();
  const latest = dataset.weekends.filter((weekend) => weekend.counted).at(-1);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setUpdateOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setUpdateOpen]);

  const exportJson = () => {
    downloadFile("attendance-data.json", JSON.stringify(dataset, null, 2), "application/json");
  };

  const exportCsv = () => {
    const rows = applyTrend(dataset.weekends, filters);
    const header = ["sunday", "saturday", "year", "month", "total", "kids", "elem", "prek", "nursery", "volunteer", "staff", "sat5", "sun9", "sun1045", "other", "elevateKids", "elevateVolunteers", "parentsOtherAdults", "awana", "specialEvent", "christmasEve", "threes", "tags", "events", "sourceFiles"];
    const lines = [header.join(",")];
    for (const weekend of rows) {
      const serviceTotal = (key: "sat5" | "sun9" | "sun1045" | "other") => {
        const slice = weekend.services[key];
        return slice.elem + slice.prek + slice.nursery + slice.volunteer + slice.staff;
      };
      lines.push(
        [
          weekend.sunday,
          weekend.saturday ?? "",
          weekend.year,
          weekend.month,
          weekend.total,
          weekend.kids,
          weekend.elem,
          weekend.prek,
          weekend.nursery,
          weekend.volunteer,
          weekend.staff,
          serviceTotal("sat5"),
          serviceTotal("sun9"),
          serviceTotal("sun1045"),
          serviceTotal("other"),
          weekend.memo.elevateKids,
          weekend.memo.elevateVolunteers,
          weekend.memo.parentsOtherAdults,
          weekend.memo.awana,
          weekend.memo.specialEvent,
          weekend.memo.christmasEve,
          weekend.threes,
          weekend.tags.join("|"),
          weekend.events.join("|"),
          weekend.sourceFiles.join("|"),
        ].map(csvEscape).join(","),
      );
    }
    downloadFile("smk-attendance-filtered.csv", lines.join("\n"), "text/csv");
  };

  return (
    <div className="min-h-screen" data-ready="true">
      <div className="h-1 bg-cobalt" />
      <div className="mx-auto flex max-w-[1440px]">
        <aside className="no-print sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line bg-white px-4 py-5 lg:flex">
          <p className="font-serif text-2xl leading-none text-cobalt">SMK</p>
          <p className="mt-2 text-sm font-semibold text-ink">Shadow Mountain Kids</p>
          <p className="mt-1 text-xs leading-5 text-slate">Attendance and ministry growth · El Cajon</p>
          <nav className="mt-6 flex flex-col gap-1">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`rounded-xl px-3 py-2 text-left text-sm font-semibold ${view === item.id ? "bg-cobalt text-white" : "text-slate hover:bg-stone-50"}`}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <p className="mt-auto text-xs leading-5 text-slate">Children’s Pastor Jesse Abeel and the SMK team · Shadow Mountain Community Church</p>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="no-print sticky top-0 z-20 border-b border-line bg-alabaster/95 px-4 py-3 backdrop-blur sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-serif text-xl text-ink lg:hidden">Shadow Mountain Kids</p>
                <p className="text-xs text-slate">
                  {custom ? "Custom data in this browser" : `Built-in master · ${dataset.workbookBuilt}`}
                  {latest ? ` · through ${formatWeekend(latest.saturday, latest.sunday)}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {custom ? <span className="rounded-full bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-950">Viewing uploaded data</span> : <span className="rounded-full bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-900">Master reconciled</span>}
                <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold">
                  <Download size={14} /> CSV
                </button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold">
                  <Printer size={14} /> Print
                </button>
                <button type="button" onClick={() => setUpdateOpen(true)} className="inline-flex items-center gap-1 rounded-full bg-cobalt px-3 py-1.5 text-xs font-semibold text-white">
                  <Upload size={14} /> Update data
                </button>
              </div>
            </div>
            <AskBar />
            <nav className="mt-3 flex gap-2 overflow-x-auto lg:hidden">
              {NAV.map((item) => (
                <button key={item.id} type="button" onClick={() => setView(item.id)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${view === item.id ? "bg-cobalt text-white" : "bg-white text-slate ring-1 ring-line"}`}>
                  {item.label}
                </button>
              ))}
            </nav>
          </header>
          <main className="px-4 py-5 sm:px-6">
            <div className="mb-4 hidden print:block">
              <p className="font-serif text-3xl text-ink">Shadow Mountain Kids · Executive attendance report</p>
              <p className="text-sm text-slate">
                {SERVICE_LABELS[filters.service]} · {METRIC_LABELS[filters.metric]}
                {filters.year === "all" ? " · all years" : ` · ${filters.year}`}
                {filters.excludeOutliers ? " · special events excluded from trends" : ""}
                {custom ? " · custom uploaded data" : " · built-in master"}
              </p>
            </div>
            <Filters />
            <div className="mt-4">
              {view === "overview" ? <Overview /> : null}
              {view === "services" ? <ServicesView /> : null}
              {view === "ages" ? <AgesView /> : null}
              {view === "volunteers" ? <VolunteersView /> : null}
              {view === "growth" ? <GrowthView /> : null}
              {view === "explorer" ? <ExplorerView anomalies={false} /> : null}
              {view === "anomalies" ? <ExplorerView anomalies /> : null}
            </div>
          </main>
        </div>
      </div>
      {updateOpen ? <UpdateData onExportJson={exportJson} /> : null}
    </div>
  );
}
