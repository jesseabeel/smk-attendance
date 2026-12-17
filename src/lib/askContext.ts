import { formatInt } from "./format";
import { formatLongDate } from "./dates";
import { applesToApples, countedWeekends } from "./metrics";
import { extraHeadcount, extraKids, listExtraServices, sliceHeadcount, sliceKids } from "./services";
import type { Anomaly, Dataset, ExtraService, ServiceKey, Slice, Weekend } from "./types";
import { SERVICE_LABELS } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const REGULAR: ServiceKey[] = ["sat5", "sun9", "sun1045"];
const SPIKE_TAGS = new Set(["easter", "kids-blast", "winter-blast", "nursery-only"]);

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function serviceParts(slice: Slice, detailed: boolean): string {
  const total = sliceHeadcount(slice);
  if (!detailed) return String(total);
  return `${total} (elem ${slice.elem}, prek ${slice.prek}, nursery ${slice.nursery}, vol ${slice.volunteer}, staff ${slice.staff})`;
}

function extraParts(service: ExtraService, detailed: boolean): string {
  const total = extraHeadcount(service);
  if (!detailed) return `${service.name}=${total}`;
  return `${service.name}=${total} (elem ${service.elem}, prek ${service.prek}, nursery ${service.nursery}, vol ${service.volunteer}, staff ${service.staff}, kids ${extraKids(service)})`;
}

function weekendLine(weekend: Weekend): string {
  const extras = listExtraServices(weekend);
  const services = REGULAR.map((key) => {
    const slice = weekend.services[key];
    const total = sliceHeadcount(slice);
    if (extras.length > 0 && total > 0) return `${key}=${serviceParts(slice, true)}`;
    return `${key}=${total}`;
  });
  if (extras.length === 0 && sliceHeadcount(weekend.services.other) > 0) {
    const names = weekend.otherServiceNames.join(", ");
    services.push(`other=${serviceParts(weekend.services.other, true)}${names ? ` [${names}]` : ""}`);
  }
  for (const service of extras) services.push(extraParts(service, true));

  const memo: string[] = [];
  if (weekend.memo.elevateKids) memo.push(`ek${weekend.memo.elevateKids}`);
  if (weekend.memo.elevateVolunteers) memo.push(`ev${weekend.memo.elevateVolunteers}`);
  if (weekend.guests) memo.push(`guests${weekend.guests}`);
  if (weekend.memo.parentsOtherAdults) memo.push(`parentsOut${weekend.memo.parentsOtherAdults}`);
  if (weekend.memo.awana) memo.push(`awana${weekend.memo.awana}`);
  if (weekend.memo.specialEvent) memo.push(`special${weekend.memo.specialEvent}`);
  if (weekend.memo.christmasEve) memo.push(`xmasOffGrid${weekend.memo.christmasEve}`);

  return [
    weekend.sunday,
    weekend.saturday ?? "",
    weekend.counted ? "" : "KEPT-OUT",
    weekend.events.join(";"),
    weekend.total,
    weekend.kids,
    weekend.elem,
    weekend.prek,
    weekend.nursery,
    weekend.threes,
    weekend.volunteer,
    weekend.staff,
    services.join("; "),
    memo.join(" "),
    weekend.notes.length ? clip(weekend.notes.join(" / "), 90) : "",
    weekend.tags.join(","),
  ].join("|");
}

function anomalyLine(anomaly: Anomaly): string {
  const when = anomaly.date ?? (anomaly.period || "no-single-date");
  return `#${anomaly.id} | ${when} | ${anomaly.category} | ${anomaly.status} | ${anomaly.type} | value ${anomaly.value ?? "—"} | ${clip(anomaly.why, 140)}`;
}

function openBlock(anomaly: Anomaly): string {
  const when = anomaly.date ? formatLongDate(anomaly.date) : anomaly.period || "No single date";
  return [
    `#${anomaly.id} | ${when} | ${anomaly.type} | status ${anomaly.status} | category ${anomaly.category}`,
    `detail: ${clip(anomaly.detail, 400)}`,
    `why: ${clip(anomaly.why, 400)}`,
    `evidence: ${clip(anomaly.evidence, 300)}`,
    `recommended: ${clip(anomaly.recommendedFix, 240)}`,
    anomaly.sourceFile ? `source: ${anomaly.sourceFile}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function isOpen(anomaly: Anomaly): boolean {
  return anomaly.category === "Unexplained" || anomaly.status === "Ask staff";
}

function isSpike(anomaly: Anomaly): boolean {
  const text = `${anomaly.why} ${anomaly.detail} ${anomaly.period}`.toLowerCase();
  return /easter|kids blast|winter blast|nursery-only|nursery only|grand prix/.test(text);
}

/**
 * Compact plain-text pack for the attendance assistant.
 * Built from the dataset currently loaded in the dashboard, including an uploaded workbook.
 */
export function buildAskContext(dataset: Dataset): string {
  const counted = countedWeekends(dataset.weekends);
  const keptOut = dataset.weekends.filter((weekend) => !weekend.counted);
  const focus = counted.at(-1);
  const focusYear = focus?.year ?? new Date().getFullYear();
  const pace = applesToApples(dataset.weekends, focusYear, "total", "all");
  const years = [...new Set(counted.map((weekend) => weekend.year))].sort();

  const lines: string[] = [];
  lines.push("SMK ATTENDANCE CONTEXT (active dataset)");
  lines.push(`source: ${dataset.sourceLabel}`);
  lines.push(`workbook built: ${dataset.workbookBuilt}`);
  lines.push(`imported: ${dataset.importedAt}`);
  lines.push(`data rows: ${formatInt(dataset.dataRows)}`);
  lines.push(`counted weekends: ${counted.length}`);
  lines.push(`kept out of the official total: ${keptOut.length}`);
  lines.push("Official total = in-grid Kids Elem + Kids PreK + Kids Nursery + Volunteer + Staff + Elevate kids + Elevate leaders + guests. Kids per volunteer excludes Elevate.");
  lines.push("Service keys: sat5 = Saturday 5:00 PM, sun9 = Sunday 9:00 AM, sun1045 = Sunday 10:45 AM. Any other name is the actual service time on that weekend.");
  lines.push("");
  lines.push("STRUCTURAL RULES");
  lines.push("- Answer only from this pack. Do not invent a number that is not printed here.");
  lines.push("- Easter Sunday and some holiday weekends replace Sunday 9:00 AM and Sunday 10:45 AM with Sun 8:00 AM, Sun 9:30 AM, and Sun 11:00 AM. sun9=0 and sun1045=0 means those regular hours were not held. The children are in the named holiday services on that same line.");
  lines.push("- August 23, 2026: 3's rooms 111 and 113 moved from Preschool (Kids PreK) to Nursery. From that Sunday, threes count inside nursery. About 39 children a weekend (range 28–50). PreK looks lower and Nursery looks higher because of the move, not because the ministry suddenly shrank or grew.");
  lines.push("- In-grid rows count in the official total: kids, volunteers, staff, Elevate kids, Elevate leaders, and guests (Parents/Other Adults). Out-of-grid guests, Midweek AWANA, special-event memos, and Christmas Eve services kept off the grid stay out. Kids per volunteer does not include Elevate.");
  lines.push("- July 4th no-kids-service weekends are omitted entirely (not stored as zero): 2021-07-04, 2022-07-03, 2023-07-02. Kids stayed with parents. They are not gaps.");
  lines.push("- A weekend belongs to the month of its Sunday.");
  lines.push("- Blank is missing data, never a counted zero. A printed 0 means that category or service was held and nobody was in it, or the hour was not held (see holiday rule).");
  if (dataset.milestones.length) {
    lines.push("Milestones:");
    for (const milestone of dataset.milestones) {
      lines.push(`- ${milestone.sunday} | ${milestone.kind} | ${milestone.label} | ${clip(milestone.note, 220)}`);
    }
  }

  lines.push("");
  lines.push("OFFICIAL TOTALS BY YEAR (counted weekends only)");
  lines.push("year | weekends | total | elem | prek | nursery | volunteer | staff | avg | elevateKids memo | awana memo | christmasEve off-grid");
  for (const year of years) {
    const rows = dataset.weekends.filter((weekend) => weekend.year === year);
    const official = rows.filter((weekend) => weekend.counted);
    const sum = (pick: (weekend: Weekend) => number) => official.reduce((total, weekend) => total + pick(weekend), 0);
    const memo = (pick: (weekend: Weekend) => number) => rows.reduce((total, weekend) => total + pick(weekend), 0);
    const total = sum((weekend) => weekend.total);
    lines.push(
      [
        year,
        official.length,
        formatInt(total),
        formatInt(sum((weekend) => weekend.elem)),
        formatInt(sum((weekend) => weekend.prek)),
        formatInt(sum((weekend) => weekend.nursery)),
        formatInt(sum((weekend) => weekend.volunteer)),
        formatInt(sum((weekend) => weekend.staff)),
        official.length ? formatInt(Math.round(total / official.length)) : "—",
        formatInt(memo((weekend) => weekend.memo.elevateKids)),
        formatInt(memo((weekend) => weekend.memo.awana)),
        formatInt(memo((weekend) => weekend.memo.christmasEve)),
      ].join(" | "),
    );
  }

  lines.push("");
  lines.push(`APPLES-TO-APPLES YTD PACE (first ${pace.find((row) => row.year === focusYear)?.weekends ?? 0} counted weekends of each year, same count as ${focusYear})`);
  lines.push("year | weekends | total | average | through | vs focus year");
  for (const row of pace) {
    const vs =
      row.deltaVsFocus == null ? "focus" : `${row.deltaVsFocus > 0 ? "+" : ""}${(row.deltaVsFocus * 100).toFixed(1)}% (${focusYear} versus this year)`;
    lines.push(
      `${row.year} | ${row.weekends} | ${formatInt(row.total)} | ${formatInt(Math.round(row.average))} | ${row.through ?? "—"} | ${vs}`,
    );
  }

  lines.push("");
  lines.push("MONTHLY AVERAGE OFFICIAL TOTAL (total / weekends that month)");
  lines.push(["year", ...MONTHS, "weekends"].join(" | "));
  for (const year of years) {
    const cells = MONTHS.map((_, index) => {
      const month = index + 1;
      const rows = counted.filter((weekend) => weekend.year === year && weekend.month === month);
      if (rows.length === 0) return "—";
      const total = rows.reduce((sum, weekend) => sum + weekend.total, 0);
      return `${Math.round(total / rows.length)} (n=${rows.length}, sum=${total})`;
    });
    const n = counted.filter((weekend) => weekend.year === year).length;
    lines.push([String(year), ...cells, String(n)].join(" | "));
  }

  lines.push("");
  lines.push("WEEKENDS one per line. Columns: sunday|saturday|flag|event|total|kids|elem|prek|nursery|threes|vol|staff|services|memo|notes|tags");
  lines.push("Memo abbreviations: guests and in-grid Elevate are in the official total. Not in the total: parentsOut, awana, special, xmasOffGrid. ek/ev appear only when Elevate was kept out of the grid.");
  lines.push("sun9 = Sunday 9:00 AM, sun1045 = Sunday 10:45 AM, sat5 = Saturday 5:00 PM. A named time such as Sun 8:00 AM is the real hour. sun9=0 and sun1045=0 on a holiday means those regular hours were not held.");
  for (const weekend of dataset.weekends) lines.push(weekendLine(weekend));

  const categories = new Map<string, number>();
  const statuses = new Map<string, number>();
  for (const anomaly of dataset.anomalies) {
    categories.set(anomaly.category, (categories.get(anomaly.category) ?? 0) + 1);
    statuses.set(anomaly.status, (statuses.get(anomaly.status) ?? 0) + 1);
  }
  const open = dataset.anomalies.filter(isOpen);

  lines.push("");
  lines.push(`ANOMALY SUMMARY (${dataset.anomalies.length} flags)`);
  lines.push(`categories: ${[...categories.entries()].map(([name, count]) => `${name} ${count}`).join(", ") || "none"}`);
  lines.push(`statuses: ${[...statuses.entries()].map(([name, count]) => `${name} ${count}`).join(", ") || "none"}`);
  lines.push(`OPEN ASK STAFF (${open.length})`);
  if (open.length === 0) lines.push("None.");
  for (const anomaly of open) {
    lines.push(openBlock(anomaly));
    lines.push("");
  }

  lines.push("KEY EXPLAINED EVENT SPIKES");
  const spikeWeekends = counted.filter((weekend) => weekend.outlier || weekend.tags.some((tag) => SPIKE_TAGS.has(tag)));
  for (const weekend of spikeWeekends) {
    const holiday = listExtraServices(weekend)
      .map((service) => `${service.name} ${extraHeadcount(service)} (kids ${extraKids(service)})`)
      .join("; ");
    lines.push(
      `${weekend.sunday} | ${weekend.events.join(", ") || weekend.tags.join(", ") || "spike"} | total ${formatInt(weekend.total)} | kids ${formatInt(weekend.kids)} | elem ${formatInt(weekend.elem)} prek ${formatInt(weekend.prek)} nursery ${formatInt(weekend.nursery)} | vol ${formatInt(weekend.volunteer)} staff ${formatInt(weekend.staff)} | ${holiday || `sat5 ${sliceHeadcount(weekend.services.sat5)} sun9 ${sliceHeadcount(weekend.services.sun9)} sun1045 ${sliceHeadcount(weekend.services.sun1045)}`} | ${clip(weekend.notes.join(" / "), 180)}`,
    );
  }
  const spikeNotes = dataset.anomalies.filter((anomaly) => anomaly.category === "Explained" && isSpike(anomaly));
  for (const anomaly of spikeNotes) {
    lines.push(`explained #${anomaly.id} | ${anomaly.date ?? anomaly.period} | ${clip(anomaly.why, 220)}`);
  }

  lines.push("");
  lines.push("ALL ANOMALIES (one line each)");
  for (const anomaly of dataset.anomalies) lines.push(anomalyLine(anomaly));

  lines.push("");
  lines.push(`Regular service labels: ${REGULAR.map((key) => `${key} = ${SERVICE_LABELS[key]}`).join("; ")}.`);
  lines.push(`Context weekends: ${dataset.weekends.length}. Counted kids sample on latest weekend: ${focus ? `${focus.sunday} kids ${focus.kids} (elem ${sliceKids(focus.services.sat5) + sliceKids(focus.services.sun9) + sliceKids(focus.services.sun1045) + sliceKids(focus.services.other)})` : "none"}.`);
  return lines.join("\n");
}
