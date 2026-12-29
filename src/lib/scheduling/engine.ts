// Pure scheduling engine: no I/O, minutes-from-midnight on a single salon-local day.
import { clipToOpen, openIntervals, type ClosedInterval, type SalonWindow } from "./open-hours";

export interface ServiceInfo {
  id: string;
  /** Part of the customer the service occupies. */
  zone: string;
  /** Whether it may run at the same time as a service on another zone. */
  parallel: boolean;
}
export interface Offer {
  specialistId: string;
  serviceId: string;
  duration: number;
  cleanup: number;
  price: number;
}
export interface WorkWindow {
  specialistId: string;
  weekday: number; // 0 = Sunday .. 6 = Saturday
  start: number;
  end: number;
}
/** Working hours for one calendar date; they replace that specialist's weekly windows on that date. */
export interface DayWindow {
  specialistId: string;
  day: string;
  start: number;
  end: number;
}
export interface Busy {
  specialistId: string;
  day: string;
  start: number;
  end: number;
}
export interface Wanted {
  serviceId: string;
  specialistId: string | null;
}
export interface PlanItem {
  serviceId: string;
  specialistId: string;
  start: number;
  end: number;
  /** End of the specialist's occupation, cleanup included. */
  busyEnd: number;
  price: number;
}
export interface Plan {
  day: string;
  items: PlanItem[];
  start: number;
  end: number;
  total: number;
  /** Minutes inside the visit when the customer has no service running. */
  waiting: number;
}
export interface EngineData {
  services: ServiceInfo[];
  offers: Offer[];
  windows: WorkWindow[];
  /** Per-date hours (optional). A specialist with any row on a date works only those windows that day. */
  dayWindows?: DayWindow[];
  busy: Busy[];
  /** Legacy salon setting retained for compatibility; it does not constrain start precision. */
  step: number;
  /** Salon-wide switch: when false every service of a customer runs one after another. */
  parallelEnabled: boolean;
  /** Specialists who never work on a customer at the same time as a colleague. */
  soloSpecialists: string[];
  /**
   * The salon's own weekly opening windows (optional). Absent or null: the salon has not turned its hours
   * on and every specialist works their own hours. A weekday without windows is closed.
   */
  salonHours?: SalonWindow[] | null;
  /** Salon-wide closures (holidays) per date (optional). Nothing can be booked in them. */
  closures?: ClosedInterval[];
}
export interface SearchOptions {
  days: string[];
  /** The visit must start at or after this minute. */
  startFrom?: number;
  /** The visit must start before this minute. */
  startBefore?: number;
  /** Nothing may start before this moment (today + lead time). */
  notBefore?: { day: string; minute: number };
  maxWaiting?: number;
}
export type Tag = "soonest" | "cheapest" | "shortest";
export interface Suggestion extends Plan {
  tags: Tag[];
}

const MAX_ORDERS = 720;
const MAX_ANCHORS_PER_DAY = 8;
const DEFAULT_MAX_WAITING = 30;
const START_PRECISION_MINUTES = 1;

export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** Two services of the same customer may overlap only on different zones, when both allow it. */
export function canOverlap(a: ServiceInfo, b: ServiceInfo): boolean {
  return a.parallel && b.parallel && a.zone !== b.zone;
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
  aStart < bEnd && bStart < aEnd;

function permutations<T>(list: T[], limit: number): T[][] {
  const out: T[][] = [];
  const walk = (rest: T[], acc: T[]) => {
    if (out.length >= limit) return;
    if (rest.length === 0) {
      out.push(acc);
      return;
    }
    rest.forEach((item, i) => walk([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, item]));
  };
  walk(list, []);
  return out;
}

function summarize(day: string, items: PlanItem[]): Plan {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const start = Math.min(...sorted.map((i) => i.start));
  const end = Math.max(...sorted.map((i) => i.end));
  let covered = 0;
  let cursor = start;
  for (const item of sorted) {
    if (item.end > cursor) {
      covered += item.end - Math.max(cursor, item.start);
      cursor = item.end;
    }
  }
  return {
    day,
    items: sorted,
    start,
    end,
    total: sorted.reduce((sum, i) => sum + i.price, 0),
    waiting: end - start - covered,
  };
}

interface DayContext {
  day: string;
  serviceById: Map<string, ServiceInfo>;
  windowsBySpecialist: Map<string, WorkWindow[]>;
  busyBySpecialist: Map<string, Busy[]>;
  parallelEnabled: boolean;
  solo: Set<string>;
}

function dayContext(data: EngineData, day: string): DayContext {
  const weekday = weekdayOf(day);
  const windowsBySpecialist = new Map<string, WorkWindow[]>();
  const dated = new Set<string>();
  for (const d of data.dayWindows ?? []) {
    if (d.day !== day) continue;
    dated.add(d.specialistId);
    const w: WorkWindow = { specialistId: d.specialistId, weekday, start: d.start, end: d.end };
    windowsBySpecialist.set(d.specialistId, [
      ...(windowsBySpecialist.get(d.specialistId) ?? []),
      w,
    ]);
  }
  for (const w of data.windows) {
    if (w.weekday !== weekday || dated.has(w.specialistId)) continue;
    windowsBySpecialist.set(w.specialistId, [
      ...(windowsBySpecialist.get(w.specialistId) ?? []),
      w,
    ]);
  }
  // Specialists only work while the salon is open.
  if (data.salonHours || data.closures?.some((c) => c.day === day)) {
    const open = openIntervals(day, weekday, data.salonHours ?? null, data.closures ?? []);
    for (const [id, list] of windowsBySpecialist) {
      windowsBySpecialist.set(id, clipToOpen(list, open));
    }
  }
  const busyBySpecialist = new Map<string, Busy[]>();
  for (const b of data.busy) {
    if (b.day !== day) continue;
    busyBySpecialist.set(b.specialistId, [...(busyBySpecialist.get(b.specialistId) ?? []), b]);
  }
  return {
    day,
    serviceById: new Map(data.services.map((s) => [s.id, s])),
    windowsBySpecialist,
    busyBySpecialist,
    parallelEnabled: data.parallelEnabled,
    solo: new Set(data.soloSpecialists),
  };
}

/** Why a slot cannot be used, or null when it is free. */
function slotProblem(
  ctx: DayContext,
  offer: Offer,
  start: number,
  placed: PlanItem[],
): "hours" | "specialist" | "customer" | null {
  const end = start + offer.duration;
  const busyEnd = end + offer.cleanup;
  const windows = ctx.windowsBySpecialist.get(offer.specialistId) ?? [];
  if (!windows.some((w) => start >= w.start && busyEnd <= w.end)) return "hours";
  const busy = ctx.busyBySpecialist.get(offer.specialistId) ?? [];
  if (busy.some((b) => overlaps(start, busyEnd, b.start, b.end))) return "specialist";
  const service = ctx.serviceById.get(offer.serviceId);
  if (!service) return "hours";
  for (const p of placed) {
    if (p.specialistId === offer.specialistId && overlaps(start, busyEnd, p.start, p.busyEnd)) {
      return "specialist";
    }
    if (overlaps(start, end, p.start, p.end)) {
      const other = ctx.serviceById.get(p.serviceId);
      const allowed =
        ctx.parallelEnabled &&
        other !== undefined &&
        canOverlap(service, other) &&
        !ctx.solo.has(offer.specialistId) &&
        !ctx.solo.has(p.specialistId);
      if (!allowed) return "customer";
    }
  }
  return null;
}

function place(
  ctx: DayContext,
  offers: Offer[],
  from: number,
  placed: PlanItem[],
  prefer: "time" | "price",
): PlanItem | null {
  let best: PlanItem | null = null;
  for (const offer of offers) {
    const windows = ctx.windowsBySpecialist.get(offer.specialistId) ?? [];
    if (windows.length === 0) continue;
    const firstWindowStart = Math.min(...windows.map((w) => w.start));
    const lastEnd = Math.max(...windows.map((w) => w.end));
    const first =
      Math.ceil(Math.max(from, firstWindowStart) / START_PRECISION_MINUTES) *
      START_PRECISION_MINUTES;
    for (
      let start = first;
      start + offer.duration + offer.cleanup <= lastEnd;
      start += START_PRECISION_MINUTES
    ) {
      if (slotProblem(ctx, offer, start, placed)) continue;
      const item: PlanItem = {
        serviceId: offer.serviceId,
        specialistId: offer.specialistId,
        start,
        end: start + offer.duration,
        busyEnd: start + offer.duration + offer.cleanup,
        price: offer.price,
      };
      const better =
        !best ||
        (prefer === "time"
          ? item.end < best.end || (item.end === best.end && item.price < best.price)
          : item.price < best.price || (item.price === best.price && item.end < best.end));
      if (better) best = item;
      break;
    }
  }
  return best;
}

const signature = (p: Plan) =>
  `${p.day}|${p.items.map((i) => `${i.serviceId}:${i.specialistId}:${i.start}`).join(",")}`;

/** Representative workable visits across days, exact next-minute starts and dayparts. */
export function findPlans(data: EngineData, wanted: Wanted[], options: SearchOptions): Plan[] {
  if (wanted.length === 0) return [];
  const offerSets = wanted.map((w) =>
    data.offers.filter(
      (o) =>
        o.serviceId === w.serviceId &&
        (w.specialistId === null || o.specialistId === w.specialistId),
    ),
  );
  if (offerSets.some((set) => set.length === 0)) return [];
  const orders = permutations(
    wanted.map((_, i) => i),
    MAX_ORDERS,
  );
  const maxWaiting = options.maxWaiting ?? DEFAULT_MAX_WAITING;
  const found = new Map<string, Plan>();

  for (const day of options.days) {
    const ctx = dayContext(data, day);
    let anchor = options.startFrom ?? 0;
    if (options.notBefore && options.notBefore.day === day) {
      anchor = Math.max(anchor, options.notBefore.minute);
    } else if (options.notBefore && day < options.notBefore.day) {
      continue;
    }
    const startBefore = options.startBefore ?? 24 * 60;
    // A bounded set of representative anchors avoids rescanning 720 service orders
    // for every minute of the day. After each feasible anchor, inspect the exact next
    // minute; also inspect the afternoon/evening boundaries for useful alternatives.
    const pending: number[] = [];
    const visited = new Set<number>();
    const addAnchor = (minute: number) => {
      if (
        minute >= anchor &&
        minute < startBefore &&
        !visited.has(minute) &&
        !pending.includes(minute)
      ) {
        pending.push(minute);
      }
    };
    // Check the first available time, then afternoon/evening, then exact next-minute alternatives.
    addAnchor(anchor);
    addAnchor(12 * 60);
    addAnchor(16 * 60);
    let attempts = 0;
    while (pending.length > 0 && attempts < MAX_ANCHORS_PER_DAY) {
      const current = pending.shift();
      if (current === undefined) break;
      if (visited.has(current)) continue;
      visited.add(current);
      attempts += 1;
      let earliestStart: number | null = null;
      for (const prefer of ["time", "price"] as const) {
        for (const order of orders) {
          const placed: PlanItem[] = [];
          for (const index of order) {
            const item = place(ctx, offerSets[index] ?? [], current, placed, prefer);
            if (!item) break;
            placed.push(item);
          }
          if (placed.length !== wanted.length) continue;
          const plan = summarize(day, placed);
          if (earliestStart === null || plan.start < earliestStart) earliestStart = plan.start;
          if (plan.start >= startBefore || plan.waiting > maxWaiting) continue;
          found.set(signature(plan), plan);
        }
      }
      if (earliestStart !== null) {
        addAnchor(Math.max(current, earliestStart) + START_PRECISION_MINUTES);
      }
    }
  }
  return [...found.values()];
}

const bySoonest = (a: Plan, b: Plan) =>
  a.day.localeCompare(b.day) || a.end - b.end || a.total - b.total || a.start - b.start;
const byCheapest = (a: Plan, b: Plan) => a.total - b.total || bySoonest(a, b);
const byShortest = (a: Plan, b: Plan) => a.end - a.start - (b.end - b.start) || bySoonest(a, b);

const partOfDay = (start: number) => (start < 12 * 60 ? "am" : start < 16 * 60 ? "pm" : "eve");

/** Picks a short, varied list: the soonest, cheapest and shortest visits, then other days and times of day. */
export function suggest(plans: Plan[], limit = 6): Suggestion[] {
  if (plans.length === 0) return [];
  const picked = new Map<string, Suggestion>();
  const add = (plan: Plan | undefined, tag?: Tag) => {
    if (!plan) return;
    const key = signature(plan);
    const existing = picked.get(key);
    if (existing) {
      if (tag && !existing.tags.includes(tag)) existing.tags.push(tag);
    } else if (picked.size < limit) {
      picked.set(key, { ...plan, tags: tag ? [tag] : [] });
    }
  };
  const soonest = [...plans].sort(bySoonest);
  add(soonest[0], "soonest");
  const totals = plans.map((p) => p.total);
  if (Math.min(...totals) !== Math.max(...totals)) add([...plans].sort(byCheapest)[0], "cheapest");
  const spans = plans.map((p) => p.end - p.start);
  if (Math.min(...spans) !== Math.max(...spans)) add([...plans].sort(byShortest)[0], "shortest");

  const bucket = (p: Plan) => `${p.day}|${partOfDay(p.start)}`;
  const usedBuckets = new Set([...picked.values()].map(bucket));
  for (const plan of soonest) {
    if (picked.size >= limit) break;
    if (usedBuckets.has(bucket(plan))) continue;
    usedBuckets.add(bucket(plan));
    add(plan);
  }
  const usedStarts = new Set([...picked.values()].map((p) => `${p.day}|${p.start}`));
  for (const plan of soonest) {
    if (picked.size >= limit) break;
    const key = `${plan.day}|${plan.start}`;
    if (usedStarts.has(key)) continue;
    usedStarts.add(key);
    add(plan);
  }
  return [...picked.values()].sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
}

export type PlanError = "unknown_service" | "hours" | "specialist" | "customer" | "past" | "grid";

/** Re-checks a chosen visit against current data and returns it with authoritative prices. */
export function validatePlan(
  data: EngineData,
  day: string,
  chosen: { serviceId: string; specialistId: string; start: number }[],
  notBefore?: { day: string; minute: number },
): { ok: true; plan: Plan } | { ok: false; error: PlanError } {
  if (chosen.length === 0) return { ok: false, error: "unknown_service" };
  const ctx = dayContext(data, day);
  const placed: PlanItem[] = [];
  for (const c of chosen) {
    const offer = data.offers.find(
      (o) => o.serviceId === c.serviceId && o.specialistId === c.specialistId,
    );
    if (!offer) return { ok: false, error: "unknown_service" };
    if (!Number.isInteger(c.start)) return { ok: false, error: "grid" };
    if (
      notBefore &&
      (day < notBefore.day || (day === notBefore.day && c.start < notBefore.minute))
    ) {
      return { ok: false, error: "past" };
    }
    const problem = slotProblem(ctx, offer, c.start, placed);
    if (problem) return { ok: false, error: problem };
    placed.push({
      serviceId: offer.serviceId,
      specialistId: offer.specialistId,
      start: c.start,
      end: c.start + offer.duration,
      busyEnd: c.start + offer.duration + offer.cleanup,
      price: offer.price,
    });
  }
  return { ok: true, plan: summarize(day, placed) };
}
