import type { ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { deltaClass, toneClass } from "../lib/format";

export function Card({
  children,
  className = "",
  hero = false,
}: {
  children: ReactNode;
  className?: string;
  hero?: boolean;
}) {
  return (
    <section className={`card print-sheet rounded-2xl border border-line p-4 sm:p-5 ${hero ? "card-hero" : ""} ${className}`}>{children}</section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate">
      <span aria-hidden className="h-px w-4 bg-gold" />
      {children}
    </p>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "watch" | "thin" | "deep" | "cobalt";
}) {
  const cls =
    tone === "cobalt"
      ? "bg-cobalt/10 text-cobalt ring-cobalt/20"
      : tone === "neutral"
        ? "bg-mist text-slate ring-line"
        : toneClass(tone);
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${cls}`}>{children}</span>;
}

export function Stat({
  label,
  value,
  detail,
  aside,
}: {
  label: string;
  value: string;
  detail?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-3 flex items-end justify-between gap-3">
        <p className="tabular text-3xl font-semibold leading-none tracking-tight text-ink sm:text-4xl">{value}</p>
        {aside}
      </div>
      {detail ? <div className="mt-3 text-sm leading-5 text-slate">{detail}</div> : null}
    </div>
  );
}

export function TrendPill({ value, children }: { value: number | null | undefined; children: ReactNode }) {
  const flat = value == null || Math.abs(value) < 0.005;
  const Icon = flat ? ArrowRight : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`trend-pill tabular ${deltaClass(value)}`}>
      <Icon size={12} strokeWidth={2.4} aria-hidden />
      {children}
    </span>
  );
}
