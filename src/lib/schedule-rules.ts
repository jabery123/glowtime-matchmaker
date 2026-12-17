/** Rules for working hours, per-date hours and time off. Pure, no I/O; the database repeats the range checks. */

export const DAY_MINUTES = 24 * 60;
/** Working hours are typed on a 5-minute grid. */
export const HOUR_STEP = 5;
/** One time-off entry may cover at most this many days. */
export const TIME_OFF_MAX_DAYS = 62;
export const REASON_MAX = 120;

export interface Window {
  start: number;
  end: number;
}

export type WindowProblem = "range" | "order" | "grid" | "overlap";

/** The windows of one day sorted by start, or the first problem that stops them from being saved. */
export function checkWindows(
  windows: Window[],
): { ok: true; windows: Window[] } | { ok: false; problem: WindowProblem } {
  const sorted = [...windows].sort((a, b) => a.start - b.start);
  for (const w of sorted) {
    if (!Number.isInteger(w.start) || !Number.isInteger(w.end))
      return { ok: false, problem: "range" };
    if (w.start < 0 || w.end > DAY_MINUTES) return { ok: false, problem: "range" };
    if (w.end <= w.start) return { ok: false, problem: "order" };
    if (w.start % HOUR_STEP !== 0 || w.end % HOUR_STEP !== 0) return { ok: false, problem: "grid" };
  }
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (prev && cur && cur.start < prev.end) return { ok: false, problem: "overlap" };
  }
  return { ok: true, windows: sorted };
}

/** Reads "9", "9:30", "۰۹:۳۰" or "21.15" as minutes from midnight; null when it is not a clock time. */
export function parseClock(raw: string): number | null {
  const text = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .trim();
  const match = /^(\d{1,2})(?:[:.٫](\d{2}))?$/.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? "0");
  if (minutes > 59 || hours > 24 || (hours === 24 && minutes > 0)) return null;
  return hours * 60 + minutes;
}

export interface WeeklyRow extends Window {
  weekday: number;
}
export interface DayRow extends Window {
  day: string;
}
export interface TimeOffRow extends Window {
  id: string;
  day: string;
  reason: string;
}

export type DayPlan =
  | { kind: "weekly"; windows: Window[]; off: TimeOffRow[] }
  | { kind: "date"; windows: Window[]; off: TimeOffRow[] }
  | { kind: "closed"; windows: Window[]; off: TimeOffRow[] };

export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

const byStart = (a: Window, b: Window) => a.start - b.start;

/**
 * What a specialist works on one date: hours set for that date replace the weekly hours;
 * a date with no hours left (or an all-day absence) is closed. Time off is listed but not subtracted.
 */
export function dayPlan(
  day: string,
  weekly: WeeklyRow[],
  dated: DayRow[],
  timeOff: TimeOffRow[],
): DayPlan {
  const off = timeOff.filter((t) => t.day === day).sort(byStart);
  const own = dated.filter((d) => d.day === day);
  const windows = (own.length > 0 ? own : weekly.filter((w) => w.weekday === weekdayOf(day)))
    .map((w) => ({ start: w.start, end: w.end }))
    .sort(byStart);
  const allDayOff = off.some((t) => t.start <= 0 && t.end >= DAY_MINUTES);
  if (windows.length === 0 || allDayOff) return { kind: "closed", windows, off };
  return { kind: own.length > 0 ? "date" : "weekly", windows, off };
}

/** Minutes of work on a day after time off is taken out. */
export function workMinutes(plan: DayPlan): number {
  if (plan.kind === "closed") return 0;
  let total = 0;
  const off = [...plan.off].sort(byStart);
  for (const w of plan.windows) {
    let cursor = w.start;
    for (const t of off) {
      const start = Math.max(w.start, t.start);
      const end = Math.min(w.end, t.end);
      if (end <= cursor || end <= start) continue;
      total += Math.max(0, start - cursor);
      cursor = Math.max(cursor, end);
    }
    total += Math.max(0, w.end - cursor);
  }
  return total;
}

const shift = (day: string, days: number) =>
  new Date(new Date(`${day}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** True only for a real Gregorian YYYY-MM-DD date; JavaScript normalisation is not accepted. */
export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Every date from `from` to `to`, both included; empty when `to` is before `from`. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  if (!isValidDay(from) || !isValidDay(to)) return out;
  for (let d = from; d <= to && out.length <= TIME_OFF_MAX_DAYS; d = shift(d, 1)) out.push(d);
  return out;
}

export type TimeOffInput = { from: string; to: string; start: number; end: number; reason: string };
export type TimeOffProblem = "dates" | "too_long" | "hours" | "reason";

/** The first problem of a time-off entry, or null when it may be saved (one row per date). */
export function timeOffProblem(input: TimeOffInput): TimeOffProblem | null {
  if (!isValidDay(input.from) || !isValidDay(input.to) || input.to < input.from) return "dates";
  if (daysBetween(input.from, input.to).length > TIME_OFF_MAX_DAYS) return "too_long";
  const hours = checkWindows([{ start: input.start, end: input.end }]);
  if (!hours.ok) return "hours";
  if (input.reason.trim().length > REASON_MAX) return "reason";
  return null;
}

const jalali = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
});

/** Jalali year, month (1-12) and day of a YYYY-MM-DD date. */
export function jalaliOf(day: string): { year: number; month: number; day: number } {
  const parts = jalali.formatToParts(new Date(`${day}T00:00:00Z`));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month"), day: get("day") };
}

/**
 * The Jalali month that contains `day`, as a calendar grid: `lead` empty cells before the first date
 * (weeks start on Saturday), then every date of the month.
 */
export function jalaliMonth(day: string): {
  first: string;
  last: string;
  lead: number;
  days: string[];
} {
  const j = jalaliOf(day);
  const first = shift(day, 1 - j.day);
  const days: string[] = [];
  for (let d = first; jalaliOf(d).month === j.month && days.length < 32; d = shift(d, 1))
    days.push(d);
  const last = days[days.length - 1] ?? first;
  // Saturday = 6 in JavaScript; Saturday is the first column.
  const lead = (weekdayOf(first) + 1) % 7;
  return { first, last, lead, days };
}

/** First date of the previous (-1) or next (+1) Jalali month. */
export function otherMonth(day: string, direction: -1 | 1): string {
  const month = jalaliMonth(day);
  return direction === 1 ? shift(month.last, 1) : jalaliMonth(shift(month.first, -1)).first;
}
