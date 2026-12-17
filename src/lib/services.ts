import type { ExtraService, Slice, Weekend } from "./types";

export function sliceHeadcount(slice: Slice): number {
  return (
    slice.elem +
    slice.prek +
    slice.nursery +
    slice.volunteer +
    slice.staff +
    (slice.guests ?? 0) +
    (slice.elevateKids ?? 0) +
    (slice.elevateVolunteers ?? 0) +
    (slice.awanaCounted ?? 0) +
    (slice.specialCounted ?? 0)
  );
}

export function sliceKids(slice: Slice): number {
  return slice.elem + slice.prek + slice.nursery;
}

export function extraHeadcount(service: ExtraService): number {
  return (
    service.elem +
    service.prek +
    service.nursery +
    service.volunteer +
    service.staff +
    (service.guests ?? 0) +
    (service.elevateKids ?? 0) +
    (service.elevateVolunteers ?? 0) +
    (service.awanaCounted ?? 0) +
    (service.specialCounted ?? 0)
  );
}

export function extraKids(service: ExtraService): number {
  return service.elem + service.prek + service.nursery;
}

/** Saturday times sort before Sunday times, then by clock time. */
export function serviceMinutes(name: string): number {
  const day = /\bsat\b/i.test(name) ? 0 : 1_440;
  const match = name.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return day + 2_000;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const ampm = match[3]?.toUpperCase();
  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;
  return day + hour * 60 + minute;
}

export function compareServiceNames(a: string, b: string): number {
  const diff = serviceMinutes(a) - serviceMinutes(b);
  return diff !== 0 ? diff : a.localeCompare(b);
}

export function listExtraServices(weekend: Weekend): ExtraService[] {
  return [...(weekend.extraServices ?? [])].sort((a, b) => compareServiceNames(a.name, b.name));
}
