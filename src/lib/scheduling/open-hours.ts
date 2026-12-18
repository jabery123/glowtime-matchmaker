// Pure helpers: the salon's open time on a date, and specialist windows clipped to it. No I/O.

export interface Interval {
  start: number;
  end: number;
}
export interface SalonWindow extends Interval {
  weekday: number; // 0 = Sunday .. 6 = Saturday
}
export interface ClosedInterval extends Interval {
  day: string;
}

const DAY: Interval = { start: 0, end: 24 * 60 };

/** Removes `cut` from every interval in `list`. */
function subtract(list: Interval[], cut: Interval): Interval[] {
  return list.flatMap((i) => {
    if (cut.end <= i.start || cut.start >= i.end) return [i];
    const out: Interval[] = [];
    if (cut.start > i.start) out.push({ start: i.start, end: cut.start });
    if (cut.end < i.end) out.push({ start: cut.end, end: i.end });
    return out;
  });
}

/**
 * When the salon is open on `day`: its windows for that weekday (none = closed) minus that date's
 * closures. `salonHours` null means the salon has not turned its hours on: open all day, closures still
 * apply.
 */
export function openIntervals(
  day: string,
  weekday: number,
  salonHours: SalonWindow[] | null,
  closures: ClosedInterval[],
): Interval[] {
  let open: Interval[] =
    salonHours === null
      ? [DAY]
      : salonHours
          .filter((w) => w.weekday === weekday)
          .map((w) => ({ start: w.start, end: w.end }))
          .sort((a, b) => a.start - b.start);
  for (const c of closures) if (c.day === day) open = subtract(open, c);
  return open;
}

/** The parts of each window that fall in open time. */
export function clipToOpen<W extends Interval>(windows: W[], open: Interval[]): W[] {
  return windows.flatMap((w) =>
    open
      .map((o) => ({ ...w, start: Math.max(w.start, o.start), end: Math.min(w.end, o.end) }))
      .filter((c) => c.end > c.start),
  );
}
