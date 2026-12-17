import { formatDelta, formatInt } from "./format";
import { formatLongDate, formatWeekend, ymd } from "./dates";
import { applesToApples, countedWeekends, lastN, shiftAdjustedKids } from "./metrics";
import { extraHeadcount, extraKids, listExtraServices, sliceHeadcount, sliceKids } from "./services";
import type { Anomaly, Dataset, ServiceKey, Weekend } from "./types";
import { SERVICE_LABELS } from "./types";

export interface LocalAskTurn {
  role: "user" | "assistant";
  content: string;
}

const REGULAR: ServiceKey[] = ["sat5", "sun9", "sun1045"];

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function monthNumber(token: string): number | null {
  const key = token.toLowerCase().replace(/\./g, "");
  if (MONTHS[key]) return MONTHS[key];
  const hit = Object.keys(MONTHS).find((name) => name.startsWith(key) && key.length >= 3);
  return hit ? MONTHS[hit] : null;
}

function parseDates(question: string): string[] {
  const found: string[] = [];
  for (const match of question.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) {
    found.push(`${match[1]}-${match[2]}-${match[3]}`);
  }
  for (const match of question.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g)) {
    let year = Number(match[3]);
    if (year < 100) year += 2000;
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) found.push(ymd(year, month, day));
  }
  for (const match of question.matchAll(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,)?\s+(20\d{2})\b/gi,
  )) {
    const month = monthNumber(match[1]);
    const day = Number(match[2]);
    const year = Number(match[3]);
    if (month && day >= 1 && day <= 31) found.push(ymd(year, month, day));
  }
  return found;
}

function findWeekend(dataset: Dataset, question: string): Weekend | null {
  const easterYear = question.match(/\beaster\s+(20\d{2})\b/i);
  if (easterYear) {
    const year = Number(easterYear[1]);
    return dataset.weekends.find((weekend) => weekend.year === year && weekend.tags.includes("easter")) ?? null;
  }
  for (const iso of parseDates(question)) {
    const match = dataset.weekends.find((weekend) => weekend.sunday === iso || weekend.saturday === iso);
    if (match) return match;
  }
  if (/\beaster\b/i.test(question)) {
    return [...dataset.weekends].reverse().find((weekend) => weekend.tags.includes("easter")) ?? null;
  }
  return null;
}

function isOpen(anomaly: Anomaly): boolean {
  return anomaly.category === "Unexplained" || anomaly.status === "Ask staff";
}

function serviceTable(weekend: Weekend): string {
  const extras = listExtraServices(weekend);
  const lines = [
    "| Service | Kids | Elem | PreK | Nur | Vol | Staff | Total |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const shortName = (label: string) => label.replace("Saturday ", "Sat ").replace("Sunday ", "Sun ").replace(" AM", "").replace(" PM", "");
  for (const key of REGULAR) {
    const slice = weekend.services[key];
    lines.push(
      `| ${shortName(SERVICE_LABELS[key])} | ${formatInt(sliceKids(slice))} | ${formatInt(slice.elem)} | ${formatInt(slice.prek)} | ${formatInt(slice.nursery)} | ${formatInt(slice.volunteer)} | ${formatInt(slice.staff)} | ${formatInt(sliceHeadcount(slice))} |`,
    );
  }
  for (const service of extras) {
    lines.push(
      `| ${shortName(service.name)} | ${formatInt(extraKids(service))} | ${formatInt(service.elem)} | ${formatInt(service.prek)} | ${formatInt(service.nursery)} | ${formatInt(service.volunteer)} | ${formatInt(service.staff)} | ${formatInt(extraHeadcount(service))} |`,
    );
  }
  if (extras.length === 0 && sliceHeadcount(weekend.services.other) > 0) {
    const slice = weekend.services.other;
    const names = weekend.otherServiceNames.join(", ") || "Other service times";
    lines.push(
      `| ${names} | ${formatInt(sliceKids(slice))} | ${formatInt(slice.elem)} | ${formatInt(slice.prek)} | ${formatInt(slice.nursery)} | ${formatInt(slice.volunteer)} | ${formatInt(slice.staff)} | ${formatInt(sliceHeadcount(slice))} |`,
    );
  }
  return lines.join("\n");
}

function memoLine(weekend: Weekend): string | null {
  const parts: string[] = [];
  if (weekend.memo.elevateKids || weekend.memo.elevateVolunteers) {
    parts.push(`Elevate ${formatInt(weekend.memo.elevateKids)} kids and ${formatInt(weekend.memo.elevateVolunteers)} volunteers`);
  }
  if (weekend.memo.parentsOtherAdults) parts.push(`parents/other adults ${formatInt(weekend.memo.parentsOtherAdults)}`);
  if (weekend.memo.awana) parts.push(`AWANA ${formatInt(weekend.memo.awana)}`);
  if (weekend.memo.specialEvent) parts.push(`special event ${formatInt(weekend.memo.specialEvent)}`);
  if (weekend.memo.christmasEve) parts.push(`Christmas Eve kept off the grid ${formatInt(weekend.memo.christmasEve)}`);
  if (parts.length === 0) return null;
  return `Kept out of the official total: ${parts.join("; ")}.`;
}

function weekendDetail(weekend: Weekend, question: string): string {
  const extras = listExtraServices(weekend);
  const label = formatWeekend(weekend.saturday, weekend.sunday);
  const event = weekend.events[0] ?? (weekend.tags.includes("easter") ? "Easter" : "");
  const sun9 = sliceHeadcount(weekend.services.sun9);
  const sun1045 = sliceHeadcount(weekend.services.sun1045);
  const holidayZero = extras.length > 0 && sun9 === 0 && sun1045 === 0;
  const askedWhyZero = /9:00|10:45|zero|show 0|why/i.test(question);

  const lead = holidayZero
    ? `**${event ? `${event} ` : ""}${label} did not hold Sunday 9:00 AM or Sunday 10:45 AM.** Those regular hours are 0 because this Sunday used ${extras.map((service) => service.name.replace(/^Sun /, "")).join(", ")} instead. The children are in those holiday services, not missing from the weekend.`
    : `**${event ? `${event} · ` : ""}${label} totaled ${formatInt(weekend.total)}.**`;

  const parts = [
    lead,
    "",
    `Official total **${formatInt(weekend.total)}** · kids ${formatInt(weekend.kids)} · elementary ${formatInt(weekend.elem)} · preschool ${formatInt(weekend.prek)} · nursery ${formatInt(weekend.nursery)} · volunteers ${formatInt(weekend.volunteer)} · staff ${formatInt(weekend.staff)}${weekend.guests ? ` · guests ${formatInt(weekend.guests)}` : ""}${(weekend.elevateKids ?? 0) + (weekend.elevateVolunteers ?? 0) > 0 ? ` · Elevate ${formatInt(weekend.elevateKids ?? 0)} kids and ${formatInt(weekend.elevateVolunteers ?? 0)} leaders (in the total, not in kids per volunteer)` : ""}.`,
  ];
  if (weekend.threes > 0) {
    const home = weekend.sunday >= "2026-08-23" ? "Nursery" : "Preschool";
    parts.push(`3's (rooms 111/113 or a 3's class): ${formatInt(weekend.threes)}, counted in ${home}.`);
  }
  parts.push("", serviceTable(weekend));
  if (holidayZero && askedWhyZero) {
    parts.push("", "Saturday 5:00 PM still ran on its own. Only the Sunday grid changed for the holiday.");
  }
  const memo = memoLine(weekend);
  if (memo) parts.push("", memo);
  if (weekend.notes.length) parts.push("", `Note from the sheet: ${weekend.notes.join(" ")}`);
  if (!weekend.counted) parts.push("", "This date is kept outside the official total.");
  return parts.join("\n");
}

function ytdAnswer(dataset: Dataset): string {
  const counted = countedWeekends(dataset.weekends);
  const focus = counted.at(-1);
  if (!focus) return "This dataset has no counted weekends yet.";
  const pace = applesToApples(dataset.weekends, focus.year, "total", "all");
  const focusRow = pace.find((row) => row.year === focus.year);
  const lines = [
    `**${focus.year} year-to-date official total is ${formatInt(focusRow?.total ?? 0)}** across ${focusRow?.weekends ?? 0} counted weekends, through ${formatLongDate(focus.sunday)}.`,
    "",
    `Apples-to-apples uses that same first ${focusRow?.weekends ?? 0} counted weekends of every year, so a partial year is not compared with a full one.`,
    "",
    "| Year | Weekends | Total | Average | Versus the focus year |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const row of pace) {
    const versus =
      row.year === focus.year || row.deltaVsFocus == null
        ? "focus"
        : `${formatDelta(row.deltaVsFocus)} (${focus.year} versus ${row.year})`;
    lines.push(`| ${row.year} | ${row.weekends} | ${formatInt(row.total)} | ${formatInt(Math.round(row.average))} | ${versus} |`);
  }
  const prior = pace.filter((row) => row.year === focus.year - 1 || row.year === focus.year - 2);
  if (prior.length) {
    const bits = prior.map((row) => `${row.year} was ${formatInt(row.total)} (${formatDelta(row.deltaVsFocus)})`);
    lines.push("", `${focus.year} compared with the two prior paces: ${bits.join("; ")}.`);
  }
  lines.push("", "These are official in-grid totals. They include Elevate and guests. AWANA, special events, and Christmas Eve services kept off the grid are not included. Kids per volunteer does not include Elevate.");
  return lines.join("\n");
}

function serviceTrend(dataset: Dataset): string {
  const pool = countedWeekends(dataset.weekends).filter((weekend) => !weekend.outlier);
  const recent = lastN(pool, 12);
  if (recent.length === 0) return "There are no regular counted weekends in the active dataset to compare services.";
  const year = recent[recent.length - 1].year;
  const weeks = new Set(recent.map((weekend) => weekend.weekOfYear));
  const prior = pool.filter((weekend) => weekend.year === year - 1 && weeks.has(weekend.weekOfYear));
  const avg = (rows: Weekend[], key: ServiceKey) =>
    rows.length ? rows.reduce((sum, weekend) => sum + sliceKids(weekend.services[key]), 0) / rows.length : null;

  const rows = REGULAR.map((key) => {
    const now = avg(recent, key) ?? 0;
    const then = avg(prior, key);
    const delta = then ? now / then - 1 : null;
    return { key, now, then, delta };
  }).sort((a, b) => (b.delta ?? -999) - (a.delta ?? -999));

  const growing = rows[0];
  const shrinking = rows[rows.length - 1];
  const grew = growing.delta != null && growing.delta > 0.005;
  const shrank = shrinking.delta != null && shrinking.delta < -0.005;

  const lead = shrank
    ? `**${SERVICE_LABELS[shrinking.key]} is the regular hour moving down the fastest** (${formatDelta(shrinking.delta)} kids versus the same weeks last year). ${grew ? `${SERVICE_LABELS[growing.key]} is the one moving up the fastest (${formatDelta(growing.delta)}).` : "None of the three regular hours is up over that window."}`
    : `**None of the three regular hours is shrinking.** ${SERVICE_LABELS[growing.key]} has moved the most (${formatDelta(growing.delta)}), and ${SERVICE_LABELS[shrinking.key]} the least (${formatDelta(shrinking.delta)}).`;

  const lines = [
    lead,
    "",
    `Window: the last ${recent.length} non-holiday counted weekends (through ${formatLongDate(recent[recent.length - 1].sunday)}), compared with the same week numbers in ${year - 1}. Easter and other tagged spikes are left out so one holiday Sunday does not decide the trend.`,
    "",
    "| Service | Kids / week now | Kids / week last year | Change |",
    "| --- | --- | --- | --- |",
  ];
  for (const row of [...rows].sort((a, b) => REGULAR.indexOf(a.key) - REGULAR.indexOf(b.key))) {
    lines.push(`| ${SERVICE_LABELS[row.key]} | ${formatInt(Math.round(row.now))} | ${row.then == null ? "—" : formatInt(Math.round(row.then))} | ${formatDelta(row.delta)} |`);
  }
  lines.push(
    "",
    "Holiday hours such as Easter 8:00, 9:30, and 11:00 AM are not a fourth ongoing service. They replace 9:00 and 10:45 on those Sundays and are tagged as outliers, so they are outside this comparison.",
  );
  return lines.join("\n");
}

function average(rows: Weekend[], pick: (weekend: Weekend) => number): number | null {
  if (rows.length === 0) return null;
  return rows.reduce((sum, weekend) => sum + pick(weekend), 0) / rows.length;
}

function threesAnswer(dataset: Dataset): string {
  const counted = countedWeekends(dataset.weekends);
  const yearRows = counted.filter((weekend) => weekend.year === 2026);
  const before = yearRows.filter((weekend) => weekend.sunday < "2026-08-23");
  const after = yearRows.filter((weekend) => weekend.sunday >= "2026-08-23");
  if (after.length === 0) {
    return "The active dataset does not include counted weekends on or after August 23, 2026, so the 3's room move is not in this file yet. On the built-in master, rooms 111 and 113 leave Preschool and are counted in Nursery from that Sunday.";
  }
  const beforeNursery = average(before, (weekend) => weekend.nursery);
  const afterNursery = average(after, (weekend) => weekend.nursery);
  const beforePrek = average(before, (weekend) => weekend.prek);
  const afterPrek = average(after, (weekend) => weekend.prek);
  const afterThrees = average(after, (weekend) => weekend.threes);
  const adjustedNursery = average(after, (weekend) => shiftAdjustedKids(weekend).nursery);
  const adjustedPrek = average(after, (weekend) => shiftAdjustedKids(weekend).prek);
  const roomLevel = after.filter((weekend) => weekend.threesRooms > 0);
  const roomAvg = average(roomLevel, (weekend) => weekend.threesRooms);

  return [
    "**On August 23, 2026, 3's rooms 111 and 113 moved from Preschool into Nursery.** The sheet lists them under Nursery from that Sunday, and the master kept Jesse's placement. Preschool looks smaller and Nursery looks larger because those children changed rows, not because a new wave arrived.",
    "",
    `- Before the move, 2026 averaged about ${formatInt(beforeNursery == null ? null : Math.round(beforeNursery))} in Nursery and ${formatInt(beforePrek == null ? null : Math.round(beforePrek))} in Preschool (${before.length} weekends).`,
    `- After the move, Nursery averages about ${formatInt(afterNursery == null ? null : Math.round(afterNursery))} and Preschool about ${formatInt(afterPrek == null ? null : Math.round(afterPrek))} (${after.length} weekends).`,
    `- The 3's themselves average about ${formatInt(afterThrees == null ? null : Math.round(afterThrees))} a weekend after the move${roomAvg == null ? "" : `, with numbered rooms 111/113 around ${formatInt(Math.round(roomAvg))} (range includes the weeks those rooms are written as 111/113)`}.`,
    `- Put the 3's back into Preschool and Nursery settles near ${formatInt(adjustedNursery == null ? null : Math.round(adjustedNursery))} while Preschool returns near ${formatInt(adjustedPrek == null ? null : Math.round(adjustedPrek))}. That is the fair comparison with the spring.`,
    "",
    "Official totals are unchanged by the move. Only the PreK versus Nursery split changes.",
  ].join("\n");
}

function openAnomalies(dataset: Dataset): string {
  const open = dataset.anomalies.filter(isOpen);
  if (open.length === 0) return "The active dataset has no open Ask staff anomalies.";
  const lines = [
    `**There are ${open.length} open “Ask staff” ${open.length === 1 ? "item" : "items"}.** These are the unexplained flags. Room counts in the master were left as recorded; nothing on SharePoint was edited.`,
    "",
  ];
  open.forEach((anomaly, index) => {
    const when = anomaly.date ? formatLongDate(anomaly.date) : anomaly.period || "No single date";
    lines.push(`**${index + 1}. #${anomaly.id} · ${when} · ${anomaly.type}**`);
    lines.push(anomaly.detail);
    lines.push(anomaly.why);
    if (anomaly.recommendedFix) lines.push(`Ask: ${anomaly.recommendedFix}`);
    lines.push("");
  });
  return lines.join("\n").trim();
}

function extremes(dataset: Dataset, question: string): string {
  const counted = countedWeekends(dataset.weekends);
  if (counted.length === 0) return "This dataset has no counted weekends yet.";
  const ranked = [...counted].sort((a, b) => b.total - a.total);
  const high = ranked[0];
  const low = ranked[ranked.length - 1];
  const wantHigh = /highest|busiest|peak|largest/.test(question);
  const wantLow = /lowest|smallest|quietest|slowest/.test(question);
  const showHigh = wantHigh || !wantLow;
  const showLow = wantLow || !wantHigh;
  const blurb = (weekend: Weekend, label: string) => {
    const event = weekend.events[0] ?? weekend.tags.filter((tag) => tag !== "threes-in-nursery").join(", ");
    return `**${label}: ${formatWeekend(weekend.saturday, weekend.sunday)} at ${formatInt(weekend.total)}**${event ? ` (${event})` : ""}. Kids ${formatInt(weekend.kids)}, volunteers ${formatInt(weekend.volunteer)}, staff ${formatInt(weekend.staff)}.`;
  };
  const lines: string[] = [];
  if (showHigh) lines.push(blurb(high, "Highest counted weekend"));
  if (showLow) lines.push(blurb(low, "Lowest counted weekend"));
  const regular = counted.filter((weekend) => !weekend.outlier);
  if (regular.length && regular[0] !== high) {
    const quietHigh = [...regular].sort((a, b) => b.total - a.total)[0];
    if (showHigh && quietHigh.sunday !== high.sunday) {
      lines.push(`Highest weekend with special-event tags set aside: ${formatWeekend(quietHigh.saturday, quietHigh.sunday)} at ${formatInt(quietHigh.total)}.`);
    }
  }
  return lines.join("\n\n");
}

function latestAnswer(dataset: Dataset): string {
  const latest = countedWeekends(dataset.weekends).at(-1);
  if (!latest) return "This dataset has no counted weekends yet.";
  return weekendDetail(latest, "latest weekend service breakdown");
}

function overview(dataset: Dataset): string {
  const counted = countedWeekends(dataset.weekends);
  const latest = counted.at(-1);
  const focusYear = latest?.year;
  const pace = focusYear ? applesToApples(dataset.weekends, focusYear, "total", "all") : [];
  const focus = pace.find((row) => row.year === focusYear);
  return [
    "I can answer from the dataset loaded in this dashboard, including a workbook you just uploaded.",
    "",
    latest
      ? `Latest counted weekend: **${formatWeekend(latest.saturday, latest.sunday)}** at **${formatInt(latest.total)}** (kids ${formatInt(latest.kids)}).`
      : "No counted weekends are loaded yet.",
    focus && focusYear ? `${focusYear} year-to-date official total: **${formatInt(focus.total)}** across ${focus.weekends} weekends.` : "",
    "",
    "Try a date such as April 20 2025, Easter 2025, the 2026 YTD comparison, which service is growing, the 3's move after August 2026, or the open anomaly questions.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Deterministic answers for the search bar when the AI gateway is unavailable.
 * Uses the same active dataset the dashboard is showing.
 */
export function answerLocally(dataset: Dataset, question: string, history: LocalAskTurn[] = []): string {
  const current = question.trim();
  const lower = current.toLowerCase();
  const priorUsers = history
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join("\n");
  const weekend = findWeekend(dataset, current) ?? (current.length < 80 ? findWeekend(dataset, priorUsers) : null);

  if (/anomal|ask staff/.test(lower)) return openAnomalies(dataset);
  if (/\b(highest|busiest|lowest|smallest|quietest)\b/.test(lower)) return extremes(dataset, lower);
  if (/\b(latest|most recent|last weekend)\b/.test(lower)) return latestAnswer(dataset);
  if (/ytd|year-to-date|year to date|apples-to-apples|\bpace\b/.test(lower) || (/\bcompare\b/.test(lower) && /20\d{2}/.test(lower) && !weekend)) {
    return ytdAnswer(dataset);
  }
  if (/3['’]?s|three-year|threes|rooms?\s*111|nursery and preschool|after august 2026/.test(lower)) return threesAnswer(dataset);
  if (/grow|shrink|fastest/.test(lower)) return serviceTrend(dataset);
  if (weekend) return weekendDetail(weekend, current);
  if (/service breakdown|by service|each service/.test(lower)) return latestAnswer(dataset);
  return overview(dataset);
}
