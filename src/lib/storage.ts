import type { Dataset, Filters, Weekend } from "./types";

const DATA_KEY = "smk.dataset.v1";
const FILTER_KEY = "smk.filters.v1";
const PLAYBOOK_KEY = "smk.playbook.v1";

export type PlayStatus = "Not Started" | "In Progress" | "Completed";
export type PlayPriority = "High" | "Medium";

export interface PlaybookProgress {
  status: PlayStatus;
  priority: PlayPriority;
}

export function loadCustomDataset(): Dataset | null {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Dataset;
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.weekends)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCustomDataset(dataset: Dataset) {
  localStorage.setItem(DATA_KEY, JSON.stringify(dataset));
}

export function clearCustomDataset() {
  localStorage.removeItem(DATA_KEY);
}

export function loadFilters(): Filters | null {
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Filters;
  } catch {
    return null;
  }
}

export function saveFilters(filters: Filters) {
  localStorage.setItem(FILTER_KEY, JSON.stringify(filters));
}

export function loadPlaybook(): Record<string, PlaybookProgress> {
  try {
    const raw = localStorage.getItem(PLAYBOOK_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PlaybookProgress>;
  } catch {
    return {};
  }
}

export function savePlaybook(progress: Record<string, PlaybookProgress>) {
  localStorage.setItem(PLAYBOOK_KEY, JSON.stringify(progress));
}

export interface WeekendDiff {
  added: string[];
  removed: string[];
  changed: { sunday: string; from: number; to: number }[];
  beforeTotal: number;
  afterTotal: number;
  beforeRange: [string, string] | null;
  afterRange: [string, string] | null;
}

export function diffWeekends(current: Weekend[], next: Weekend[]): WeekendDiff {
  const before = new Map(current.map((weekend) => [weekend.sunday, weekend]));
  const after = new Map(next.map((weekend) => [weekend.sunday, weekend]));
  const added: string[] = [];
  const removed: string[] = [];
  const changed: WeekendDiff["changed"] = [];
  for (const [sunday, weekend] of after) {
    const previous = before.get(sunday);
    if (!previous) added.push(sunday);
    else if (previous.total !== weekend.total || previous.counted !== weekend.counted) {
      changed.push({ sunday, from: previous.total, to: weekend.total });
    }
  }
  for (const sunday of before.keys()) {
    if (!after.has(sunday)) removed.push(sunday);
  }
  const counted = (rows: Weekend[]) => rows.filter((weekend) => weekend.counted);
  const range = (rows: Weekend[]): [string, string] | null => {
    const list = counted(rows);
    if (list.length === 0) return null;
    return [list[0].sunday, list[list.length - 1].sunday];
  };
  const sum = (rows: Weekend[]) => counted(rows).reduce((total, weekend) => total + weekend.total, 0);
  return {
    added: added.sort(),
    removed: removed.sort(),
    changed: changed.sort((a, b) => (a.sunday < b.sunday ? -1 : 1)),
    beforeTotal: sum(current),
    afterTotal: sum(next),
    beforeRange: range([...current].sort((a, b) => (a.sunday < b.sunday ? -1 : 1))),
    afterRange: range([...next].sort((a, b) => (a.sunday < b.sunday ? -1 : 1))),
  };
}

export function mergeWeekend(dataset: Dataset, weekend: Weekend, sourceLabel: string): Dataset {
  const weekends = dataset.weekends.filter((item) => item.sunday !== weekend.sunday);
  weekends.push(weekend);
  weekends.sort((a, b) => (a.sunday < b.sunday ? -1 : 1));
  return {
    ...dataset,
    weekends,
    sourceLabel,
    importedAt: new Date().toISOString(),
  };
}
