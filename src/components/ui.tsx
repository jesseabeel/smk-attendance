import type { ReactNode } from "react";
import { toneClass } from "../lib/format";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`card print-sheet rounded-2xl border border-line bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 ${className}`}>
      {children}
    </section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate">{children}</p>;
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
        ? "bg-stone-100 text-slate ring-stone-200"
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
      <div className="mt-2 flex items-end justify-between gap-3">
        <p className="tabular text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{value}</p>
        {aside}
      </div>
      {detail ? <div className="mt-2 text-sm leading-5 text-slate">{detail}</div> : null}
    </div>
  );
}
