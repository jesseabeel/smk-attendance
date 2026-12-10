export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function ymd(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function utcIso(value: Date): string {
  return ymd(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
}

export function localIso(value: Date): string {
  return ymd(value.getFullYear(), value.getMonth() + 1, value.getDate());
}

/** Calendar date for an Excel cell, without shifting across midnight. */
export function isoFromUnknown(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const utcMidnight =
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0;
    return utcMidnight ? utcIso(value) : localIso(value);
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 20000 && value < 80000) {
    const ms = Math.round((value - 25569) * 86400 * 1000);
    return utcIso(new Date(ms));
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const us = trimmed.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/);
    if (us) {
      let year = Number(us[3]);
      if (year < 100) year += 2000;
      const month = Number(us[1]);
      const day = Number(us[2]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return ymd(year, month, day);
    }
  }
  return null;
}

export function weekday(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return utcIso(new Date(Date.UTC(year, month - 1, day + days)));
}

/** Week index 1–53 from January 1 of that Sunday's year. Sundays land on distinct weeks. */
export function weekOfYear(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  const current = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
  const start = Math.floor(Date.UTC(year, 0, 1) / 86400000);
  return Math.min(53, Math.floor((current - start) / 7) + 1);
}

export function datesFromFilename(name: string): string[] {
  const out: string[] = [];
  const re = /(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/g;
  for (const match of name.matchAll(re)) {
    let year = Number(match[3]);
    if (year < 100) year += 2000;
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2015 && year <= 2040) {
      out.push(ymd(year, month, day));
    }
  }
  return out;
}

export function chooseSunday(candidates: string[]): string | null {
  const unique = [...new Set(candidates)].filter(Boolean).sort();
  const sundays = unique.filter((iso) => weekday(iso) === 0);
  if (sundays.length >= 1) return sundays[sundays.length - 1];
  if (unique.length === 0) return null;
  const last = unique[unique.length - 1];
  if (weekday(last) === 6) return addDays(last, 1);
  return last;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatLongDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

export function formatWeekend(saturday: string | null, sunday: string): string {
  const [year, month, day] = sunday.split("-").map(Number);
  if (!saturday) return `${MONTHS[month - 1]} ${day}, ${year}`;
  const [, satMonth, satDay] = saturday.split("-").map(Number);
  if (satMonth === month) return `${MONTHS[month - 1]} ${satDay}–${day}, ${year}`;
  return `${MONTHS[satMonth - 1]} ${satDay} – ${MONTHS[month - 1]} ${day}, ${year}`;
}

export function formatMonth(month: number): string {
  return MONTHS[month - 1] ?? "";
}
