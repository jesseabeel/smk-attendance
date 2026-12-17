import { useEffect } from "react";
import { CalendarDays, Clock3, Download, HeartHandshake, LayoutDashboard, Printer, ShieldAlert, TrendingUp, Upload, UsersRound, type LucideIcon } from "lucide-react";
import { AskBar } from "./components/AskBar";
import { DataSources } from "./components/DataSources";
import { Filters } from "./components/Filters";
import { SmkMark } from "./components/Mark";
import { ThemeToggle } from "./components/ThemeToggle";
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

const NAV: { id: ViewId; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "services", label: "Services", icon: Clock3 },
  { id: "ages", label: "Age groups", icon: UsersRound },
  { id: "volunteers", label: "Volunteers", icon: HeartHandshake },
  { id: "growth", label: "Growth", icon: TrendingUp },
  { id: "explorer", label: "Weekends", icon: CalendarDays },
  { id: "anomalies", label: "Anomalies", icon: ShieldAlert },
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
    const header = ["sunday", "saturday", "year", "month", "total", "kids", "elem", "prek", "nursery", "volunteer", "staff", "guests", "sat5", "sun9", "sun1045", "other", "elevateKids", "elevateVolunteers", "parentsOtherAdults", "awana", "specialEvent", "christmasEve", "threes", "tags", "events", "sourceFiles"];
    const lines = [header.join(",")];
    for (const weekend of rows) {
      const serviceTotal = (key: "sat5" | "sun9" | "sun1045" | "other") => {
        const slice = weekend.services[key];
        return slice.elem + slice.prek + slice.nursery + slice.volunteer + slice.staff + (slice.guests ?? 0);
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
          weekend.guests ?? 0,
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
      <div className="brand-bar" />
      <div className="mx-auto flex max-w-[1440px]">
        <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-paper/80 px-3.5 py-5 backdrop-blur-xl lg:flex">
          <div className="flex items-center gap-3 px-1.5">
            <SmkMark className="h-11 w-11 shrink-0" />
            <div className="min-w-0">
              <p className="font-serif text-[1.35rem] leading-none text-ink">SMK</p>
            </div>
          </div>
          <p className="mt-4 px-1.5 text-sm font-semibold leading-5 text-ink">Shadow Mountain Kids</p>
          <p className="mt-1 px-1.5 text-xs leading-5 text-slate">Attendance and ministry growth · El Cajon</p>
          <nav className="mt-6 flex flex-col gap-1">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button key={item.id} type="button" onClick={() => setView(item.id)} className={`nav-item ${active ? "nav-item-active" : ""}`} aria-current={active ? "page" : undefined}>
                  <Icon size={16} strokeWidth={1.75} className={active ? "text-gold" : "text-slate"} />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="mt-auto space-y-4 px-1.5 pt-6">
            <ThemeToggle />
            <p className="text-xs leading-5 text-slate">Children’s Pastor Jesse Abeel and the SMK team · Shadow Mountain Community Church</p>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="no-print sticky top-0 z-20 border-b border-line bg-alabaster/80 px-4 py-3 shadow-[0_10px_30px_-24px_rgba(15,41,66,0.45)] backdrop-blur-xl sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <SmkMark className="h-9 w-9 lg:hidden" />
                <div>
                  <p className="font-serif text-xl text-ink lg:hidden">Shadow Mountain Kids</p>
                  <p className="text-xs text-slate">
                    {custom ? "Custom data in this browser" : `Built-in master · ${dataset.workbookBuilt}`}
                    {latest ? ` · through ${formatWeekend(latest.saturday, latest.sunday)}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {custom ? <span className="rounded-full bg-gold-soft px-2 py-1 text-[11px] font-semibold text-gold-ink">Viewing uploaded data</span> : <span className="rounded-full bg-emerald-soft px-2 py-1 text-[11px] font-semibold text-emerald">Master reconciled</span>}
                <span className="lg:hidden">
                  <ThemeToggle compact />
                </span>
                <button type="button" onClick={exportCsv} className="tool-btn">
                  <Download size={14} /> CSV
                </button>
                <button type="button" onClick={() => window.print()} className="tool-btn">
                  <Printer size={14} /> Print
                </button>
                <button type="button" onClick={() => setUpdateOpen(true)} className="tool-btn tool-btn-primary">
                  <Upload size={14} /> Update data
                </button>
              </div>
            </div>
            <AskBar />
            <nav className="mt-3 flex gap-2 overflow-x-auto pb-0.5 lg:hidden">
              {NAV.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button key={item.id} type="button" onClick={() => setView(item.id)} className={`pill inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${active ? "bg-cobalt text-on-cobalt" : "bg-paper text-slate ring-1 ring-line"}`}>
                    <Icon size={13} strokeWidth={1.75} />
                    {item.label}
                  </button>
                );
              })}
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
            <DataSources latest={latest ?? null} />
          </main>
        </div>
      </div>
      {updateOpen ? <UpdateData onExportJson={exportJson} /> : null}
    </div>
  );
}
