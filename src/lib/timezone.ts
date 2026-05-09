import { REPORTING_TIMEZONE } from "./constants";

const dateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORTING_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dateTimeFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORTING_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatIstDate(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return dateFmt.format(d); // YYYY-MM-DD
}

export function formatIstDateTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  // en-CA gives YYYY-MM-DD, HH:MM:SS — normalize to space separator
  return dateTimeFmt.format(d).replace(",", "");
}

// Convert a UTC date to the corresponding local-clock parts in IST.
export function getIstParts(d: Date): {
  year: number;
  month: number;
  day: number;
  weekday: number; // 1=Mon … 7=Sun
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: REPORTING_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const y = Number(get("year"));
  const m = Number(get("month"));
  const day = Number(get("day"));
  const w = get("weekday");
  const map: Record<string, number> = {
    Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7,
  };
  return { year: y, month: m, day, weekday: map[w] ?? 1 };
}

// IST is UTC+5:30 with no DST.
const IST_OFFSET_MIN = 5 * 60 + 30;

// Build a UTC instant from an IST clock time (year/month/day at 00:00).
function istClockToUtc(year: number, month: number, day: number): Date {
  // ms = Date.UTC(...) - IST offset (because IST is ahead of UTC)
  return new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MIN * 60 * 1000);
}

export function startOfTodayIstUtc(now: Date = new Date()): Date {
  const { year, month, day } = getIstParts(now);
  return istClockToUtc(year, month, day);
}

// Monday-based week start.
export function startOfWeekIstUtc(now: Date = new Date()): Date {
  const today = startOfTodayIstUtc(now);
  const { weekday } = getIstParts(now); // 1..7 (Mon..Sun)
  return new Date(today.getTime() - (weekday - 1) * 24 * 60 * 60 * 1000);
}

export function startOfMonthIstUtc(now: Date = new Date()): Date {
  const { year, month } = getIstParts(now);
  return istClockToUtc(year, month, 1);
}
