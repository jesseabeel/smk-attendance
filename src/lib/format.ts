export function formatInt(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

export function formatRatio(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(1);
}

export function formatDelta(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return "—";
  const pct = value * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(digits)}%`;
}

export function deltaClass(value: number | null | undefined, higherIsBetter = true): string {
  if (value == null || Math.abs(value) < 0.005) return "text-slate";
  const up = value > 0;
  const good = higherIsBetter ? up : !up;
  return good ? "text-emerald" : "text-coral";
}

export function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function csvEscape(value: string | number | boolean | null | undefined): string {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toneClass(tone: "deep" | "good" | "watch" | "thin"): string {
  if (tone === "thin") return "bg-coral-soft text-coral ring-coral/25";
  if (tone === "watch") return "bg-gold-soft text-gold-ink ring-gold/30";
  if (tone === "deep") return "bg-sky-soft text-sky-ink ring-navy/25";
  return "bg-emerald-soft text-emerald ring-emerald/25";
}
