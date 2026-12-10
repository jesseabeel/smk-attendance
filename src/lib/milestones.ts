import type { Milestone } from "./types";

/**
 * Dates confirmed in the workbook Notes and Anomalies tabs.
 * Totals are not stored here — the dashboard reads them from the weekend rows.
 */
export const MILESTONES: Milestone[] = [
  {
    id: "july4-2021",
    sunday: "2021-07-04",
    label: "July 4 · no kids services",
    kind: "closure",
    note: "Weekend of July 3–4, 2021. Kids stayed with their parents. Not a gap, and not in weekends counted.",
  },
  {
    id: "july4-2022",
    sunday: "2022-07-03",
    label: "July 4 · no kids services",
    kind: "closure",
    note: "Weekend of July 2–3, 2022. No kids services. Left out of weekends counted.",
  },
  {
    id: "winter-blast",
    sunday: "2022-12-04",
    label: "Winter Blast",
    kind: "outlier",
    note: "Special event confirmed by Jesse on December 9, 2026. Counted in the official total.",
  },
  {
    id: "july4-2023",
    sunday: "2023-07-02",
    label: "July 4 · no kids services",
    kind: "closure",
    note: "Weekend of July 1–2, 2023. No kids services. Left out of weekends counted.",
  },
  {
    id: "kids-blast-launch",
    sunday: "2023-04-16",
    label: "Kids Blast Launch",
    kind: "outlier",
    note: "Launch weekend confirmed by Jesse on December 9, 2026.",
  },
  {
    id: "kids-blast",
    sunday: "2023-05-07",
    label: "Kids Blast",
    kind: "outlier",
    note: "Kids Blast confirmed by Jesse on December 9, 2026.",
  },
  {
    id: "nursery-only-2024-12-29",
    sunday: "2024-12-29",
    label: "Nursery-only weekend",
    kind: "outlier",
    note: "Nursery-only weekend (live nativity / candlelight pattern). Low total is real.",
  },
  {
    id: "threes-shift",
    sunday: "2026-08-23",
    label: "3's rooms move into Nursery",
    kind: "structural",
    note: "Rooms 111 and 113 (3-year-olds) leave Preschool and are counted under Nursery from this Sunday. About 39 children a weekend, range 28–50. Jesse kept the sheet's new placement.",
  },
];

export function milestoneOn(sunday: string): Milestone | undefined {
  return MILESTONES.find((item) => item.sunday === sunday);
}
