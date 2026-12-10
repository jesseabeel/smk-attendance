import { useState } from "react";
import { Download, RotateCcw, Upload, X } from "lucide-react";
import { useApp } from "../context/AppState";
import { formatLongDate } from "../lib/dates";
import { formatInt } from "../lib/format";
import { ParseError, parseDatasetJson, parseWorkbookBytes } from "../lib/parseWorkbook";
import { diffWeekends, mergeWeekend, type WeekendDiff } from "../lib/storage";
import type { Dataset } from "../lib/types";

interface Preview {
  fileName: string;
  warnings: string[];
  kind: string;
  next: Dataset;
  diff: WeekendDiff;
}

export function UpdateData({ onExportJson }: { onExportJson: () => void }) {
  const { dataset, setUpdateOpen, applyDataset, resetDataset } = useApp();
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setUpdateOpen(false);
    setPreview(null);
    setError(null);
  };

  const ingest = async (file: File) => {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const name = file.name;
      let next: Dataset;
      let kind: string;
      let warnings: string[] = [];
      if (name.toLowerCase().endsWith(".json") || file.type.includes("json")) {
        next = parseDatasetJson(await file.text());
        kind = "JSON dataset";
      } else {
        const parsed = parseWorkbookBytes(await file.arrayBuffer(), name);
        if (parsed.kind === "master") {
          next = parsed.dataset;
          kind = "Master workbook";
          warnings = parsed.warnings;
        } else {
          next = mergeWeekend(dataset, parsed.weekend, name);
          kind = "Weekly sheet";
          warnings = parsed.warnings;
        }
      }
      next = { ...next, sourceLabel: name, importedAt: new Date().toISOString() };
      setPreview({ fileName: name, warnings, kind, next, diff: diffWeekends(dataset.weekends, next.weekends) });
    } catch (reason) {
      setError(reason instanceof ParseError ? reason.message : "That file could not be read.");
    } finally {
      setBusy(false);
    }
  };

  const onFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void ingest(file);
  };

  const diff = preview?.diff;
  const rangeText = (range: [string, string] | null) =>
    range ? `${formatLongDate(range[0])} – ${formatLongDate(range[1])}` : "—";

  return (
    <div className="drawer-backdrop no-print fixed inset-0 z-50 flex items-end justify-center bg-scrim p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close" onClick={close} />
      <div className="dialog-sheet relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-line bg-alabaster shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-paper px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">Ongoing data</p>
            <h2 id="update-title" className="font-serif text-2xl text-ink">Update attendance</h2>
          </div>
          <button type="button" onClick={close} className="rounded-full p-2 text-slate hover:bg-mist" aria-label="Close update dialog">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <p className="text-sm leading-6 text-slate">
            Drop a newer SMK Attendance Master workbook, a single weekend sheet, or a JSON export from this dashboard. Nothing is saved until you apply the preview. Uploaded data stays in this browser until you reset or export it into the repo.
          </p>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              onFiles(event.dataTransfer.files);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-8 text-center ${
              dragOver ? "border-cobalt bg-paper" : "border-line bg-paper"
            }`}
          >
            <Upload className="text-cobalt" size={22} />
            <span className="mt-2 text-sm font-semibold text-ink">{busy ? "Reading…" : "Drop a file, or click to browse"}</span>
            <span className="mt-1 text-xs text-slate">.xlsx master, .xlsx weekend sheet, or .json</span>
            <input
              type="file"
              accept=".xlsx,.xls,.json,application/json"
              className="sr-only"
              onChange={(event) => onFiles(event.target.files)}
            />
          </label>
          {error ? <p className="rounded-xl bg-coral-soft px-3 py-2 text-sm text-coral">{error}</p> : null}
          {preview && diff ? (
            <div className="rounded-2xl border border-line bg-paper p-4">
              <p className="text-sm font-semibold text-ink">
                {preview.kind}: {preview.fileName}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate">Weekends added</dt>
                  <dd className="tabular font-semibold">{diff.added.length}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate">Weekends updated</dt>
                  <dd className="tabular font-semibold">{diff.changed.length}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate">Removed</dt>
                  <dd className="tabular font-semibold">{diff.removed.length}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate">Official total</dt>
                  <dd className="tabular font-semibold">
                    {formatInt(diff.beforeTotal)} → {formatInt(diff.afterTotal)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs uppercase tracking-wide text-slate">Date range</dt>
                  <dd className="text-sm">
                    {rangeText(diff.beforeRange)} → {rangeText(diff.afterRange)}
                  </dd>
                </div>
              </dl>
              <ChangeList title="New weekends" dates={diff.added} />
              <ChangeList
                title="Updated totals"
                dates={diff.changed.slice(0, 8).map((row) => `${row.sunday}: ${formatInt(row.from)} → ${formatInt(row.to)}`)}
                extra={Math.max(0, diff.changed.length - 8)}
              />
              {preview.warnings.map((warning) => (
                <p key={warning} className="mt-2 text-xs leading-5 text-gold-ink">
                  {warning}
                </p>
              ))}
              <button
                type="button"
                onClick={() => {
                  applyDataset(preview.next);
                  close();
                }}
                className="tool-btn tool-btn-primary mt-4 w-full justify-center px-4 py-2.5 text-sm"
              >
                Apply to this browser
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onExportJson} className="tool-btn">
              <Download size={14} /> Export dataset (.json)
            </button>
            <button
              type="button"
              onClick={() => {
                resetDataset();
                setPreview(null);
              }}
              className="tool-btn"
            >
              <RotateCcw size={14} /> Reset to built-in master
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChangeList({ title, dates, extra = 0 }: { title: string; dates: string[]; extra?: number }) {
  if (dates.length === 0) return null;
  const shown = dates.slice(0, 8);
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate">{title}</p>
      <ul className="mt-1 space-y-0.5 text-xs text-ink tabular">
        {shown.map((item) => (
          <li key={item}>{item}</li>
        ))}
        {dates.length > shown.length || extra > 0 ? <li className="text-slate">+ {Math.max(dates.length - shown.length, extra)} more</li> : null}
      </ul>
    </div>
  );
}
