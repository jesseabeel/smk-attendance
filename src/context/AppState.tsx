import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { builtInDataset } from "../data/builtIn";
import type { Dataset, Filters } from "../lib/types";
import { clearCustomDataset, loadCustomDataset, loadFilters, saveCustomDataset, saveFilters } from "../lib/storage";

export type ViewId = "overview" | "services" | "ages" | "volunteers" | "growth" | "explorer" | "anomalies";

export const DEFAULT_FILTERS: Filters = {
  year: "all",
  from: null,
  to: null,
  service: "all",
  metric: "total",
  excludeOutliers: false,
};

interface AppContextValue {
  dataset: Dataset;
  custom: boolean;
  filters: Filters;
  setFilters: (update: Filters | ((current: Filters) => Filters)) => void;
  applyDataset: (dataset: Dataset) => void;
  resetDataset: () => void;
  view: ViewId;
  setView: (view: ViewId) => void;
  updateOpen: boolean;
  setUpdateOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function viewFromHash(): ViewId {
  const hash = window.location.hash.replace("#", "");
  if (
    hash === "overview" ||
    hash === "services" ||
    hash === "ages" ||
    hash === "volunteers" ||
    hash === "growth" ||
    hash === "explorer" ||
    hash === "anomalies"
  ) {
    return hash;
  }
  return "overview";
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [dataset, setDataset] = useState<Dataset>(() => loadCustomDataset() ?? builtInDataset);
  const [custom, setCustom] = useState(() => loadCustomDataset() != null);
  const [filters, setFiltersState] = useState<Filters>(() => loadFilters() ?? DEFAULT_FILTERS);
  const [view, setViewState] = useState<ViewId>(() => viewFromHash());
  const [updateOpen, setUpdateOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setViewState(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const setView = (next: ViewId) => {
    setViewState(next);
    const url = `${window.location.pathname}${window.location.search}#${next}`;
    if (window.location.hash !== `#${next}`) window.history.replaceState(null, "", url);
  };

  const setFilters = (update: Filters | ((current: Filters) => Filters)) => {
    setFiltersState((current) => {
      const next = typeof update === "function" ? update(current) : update;
      saveFilters(next);
      return next;
    });
  };

  const applyDataset = (next: Dataset) => {
    setDataset(next);
    setCustom(true);
    saveCustomDataset(next);
  };

  const resetDataset = () => {
    clearCustomDataset();
    setDataset(builtInDataset);
    setCustom(false);
  };

  const value = useMemo(
    () => ({ dataset, custom, filters, setFilters, applyDataset, resetDataset, view, setView, updateOpen, setUpdateOpen }),
    [dataset, custom, filters, view, updateOpen],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppStateProvider");
  return value;
}
