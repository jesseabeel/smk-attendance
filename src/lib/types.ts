export const OFFICIAL_CATEGORIES = [
  "Kids Elem",
  "Kids PreK",
  "Kids Nursery",
  "Volunteer",
  "Staff",
] as const;

export const THREES_SHIFT_SUNDAY = "2026-08-23";

export type ServiceKey = "sat5" | "sun9" | "sun1045" | "other";

export type MetricKey =
  | "total"
  | "kids"
  | "elem"
  | "prek"
  | "nursery"
  | "volunteer"
  | "staff";

export type ServiceFilter = "all" | "sat5" | "sun9" | "sun1045";

export interface Slice {
  elem: number;
  prek: number;
  nursery: number;
  volunteer: number;
  staff: number;
  volNursery: number;
  volPrek: number;
  volElem: number;
  volCheckin: number;
  volOther: number;
  volAdult: number;
  volStudent: number;
  volEstimated: number;
  /**
   * Parents/Other Adults with In Grid = Y. Counted in the weekend total and labeled Guests.
   * Omitted when this service has none, so older weekends stay unchanged.
   */
  guests?: number;
  /** In-grid Elevate kids. In the headcount, not in kids-per-volunteer. */
  elevateKids?: number;
  /** In-grid Elevate leaders. In the headcount, not in the volunteer side of the ratio. */
  elevateVolunteers?: number;
  /** In-grid AWANA. Omitted when AWANA is still a memo. */
  awanaCounted?: number;
  /** In-grid special-event rows. Omitted when the event is still a memo. */
  specialCounted?: number;
  /** 3-year-olds in rooms 111/113 or a “3's” class, including Ministry Platform's “3's (MP)”. */
  threes: number;
  /** Rooms explicitly numbered 111 or 113. Excludes the lumped “3's (MP)” row. */
  threesRooms: number;
}

export interface Memo {
  elevateKids: number;
  elevateVolunteers: number;
  parentsOtherAdults: number;
  awana: number;
  specialEvent: number;
  /** Official categories marked out of the grid. On the year tabs this is "Christmas Eve services". */
  christmasEve: number;
}

/** One named service time outside Saturday 5:00, Sunday 9:00, and Sunday 10:45. */
export interface ExtraService {
  name: string;
  elem: number;
  prek: number;
  nursery: number;
  volunteer: number;
  staff: number;
  /** In-grid guests at this service time. Omitted when there are none. */
  guests?: number;
  elevateKids?: number;
  elevateVolunteers?: number;
  awanaCounted?: number;
  specialCounted?: number;
}

export interface Weekend {
  sunday: string;
  saturday: string | null;
  year: number;
  month: number;
  weekOfYear: number;
  total: number;
  kids: number;
  elem: number;
  prek: number;
  nursery: number;
  volunteer: number;
  staff: number;
  /** In-grid Parents/Other Adults, labeled Guests. Omitted when the weekend has none. */
  guests?: number;
  /** In-grid Elevate kids. Counted in the total, not in kids per volunteer. */
  elevateKids?: number;
  /** In-grid Elevate leaders. Counted in the total, not in kids per volunteer. */
  elevateVolunteers?: number;
  awanaCounted?: number;
  specialCounted?: number;
  /** Counts with no service hour, such as egg-hunt guests. Omitted from per-service charts. */
  notSplit?: Slice;
  services: Record<ServiceKey, Slice>;
  otherServiceNames: string[];
  /**
   * In-grid counts for each non-regular service time (Easter 8:00 / 9:30 / 11:00, Christmas hours, and so on).
   * These already sit inside `services.other`. Omitted when the weekend only used the three regular hours.
   */
  extraServices?: ExtraService[];
  memo: Memo;
  events: string[];
  notes: string[];
  sourceFiles: string[];
  fillMethods: string[];
  tags: string[];
  outlier: boolean;
  /** False for sheets kept entirely out of the official total, such as Christmas Eve services. */
  counted: boolean;
  threes: number;
  threesRooms: number;
}

export interface Anomaly {
  id: number;
  severity: string;
  type: string;
  /** ISO date when the period cell is a single weekend Sunday (or Saturday). */
  date: string | null;
  period: string;
  detail: string;
  value: number | null;
  comparedTo: number | null;
  pctDiff: number | null;
  sourceFile: string;
  category: string;
  why: string;
  evidence: string;
  recommendedFix: string;
  status: string;
  changeMade: string;
}

export interface Milestone {
  id: string;
  sunday: string;
  label: string;
  kind: "outlier" | "structural" | "closure";
  /** Present when this date has no counted weekend (July 4 closures). */
  note: string;
}

export interface Dataset {
  schemaVersion: 1;
  importedAt: string;
  sourceLabel: string;
  workbookBuilt: string;
  dataRows: number;
  notes: string[];
  milestones: Milestone[];
  anomalies: Anomaly[];
  weekends: Weekend[];
}

export interface Filters {
  year: "all" | number;
  from: string | null;
  to: string | null;
  service: ServiceFilter;
  metric: MetricKey;
  excludeOutliers: boolean;
}

export const SERVICE_LABELS: Record<ServiceKey | "all", string> = {
  all: "All services",
  sat5: "Saturday 5:00 PM",
  sun9: "Sunday 9:00 AM",
  sun1045: "Sunday 10:45 AM",
  other: "Other service times",
};

export const METRIC_LABELS: Record<MetricKey, string> = {
  total: "Total",
  kids: "Kids only",
  elem: "Elementary",
  prek: "Preschool",
  nursery: "Nursery",
  volunteer: "Volunteers",
  staff: "Staff",
};

export function emptySlice(): Slice {
  return {
    elem: 0,
    prek: 0,
    nursery: 0,
    volunteer: 0,
    staff: 0,
    volNursery: 0,
    volPrek: 0,
    volElem: 0,
    volCheckin: 0,
    volOther: 0,
    volAdult: 0,
    volStudent: 0,
    volEstimated: 0,
    threes: 0,
    threesRooms: 0,
  };
}

export function emptyMemo(): Memo {
  return {
    elevateKids: 0,
    elevateVolunteers: 0,
    parentsOtherAdults: 0,
    awana: 0,
    specialEvent: 0,
    christmasEve: 0,
  };
}

export function addNum(a: number, b: number): number {
  return a + b;
}
