import { describe, expect, it } from "vitest";
import { findPlans, validatePlan, type EngineData } from "@/lib/scheduling/engine";

// 2026-12-12 is a Saturday (weekday 6); 2026-12-19 is the next Saturday.
const DAY = "2026-12-12";
const NEXT = "2026-12-19";
const base: EngineData = {
  step: 15,
  services: [{ id: "cut", zone: "hair", parallel: true }],
  offers: [{ specialistId: "hairA", serviceId: "cut", duration: 60, cleanup: 0, price: 300 }],
  windows: [{ specialistId: "hairA", weekday: 6, start: 540, end: 1080 }],
  busy: [],
  parallelEnabled: true,
  soloSpecialists: [],
};
const cut = [{ serviceId: "cut", specialistId: null }];

describe("hours set for one date", () => {
  it("replace the weekly hours on that date only", () => {
    const data = {
      ...base,
      dayWindows: [{ specialistId: "hairA", day: DAY, start: 840, end: 960 }],
    };
    const today = findPlans(data, cut, { days: [DAY] });
    expect(Math.min(...today.map((p) => p.start))).toBe(840);
    expect(Math.max(...today.map((p) => p.end))).toBeLessThanOrEqual(960);
    const nextWeek = findPlans(data, cut, { days: [NEXT] });
    expect(Math.min(...nextWeek.map((p) => p.start))).toBe(540);
  });

  it("open a day that has no weekly hours", () => {
    // 2026-12-13 is a Sunday: no weekly window.
    expect(findPlans(base, cut, { days: ["2026-12-13"] })).toHaveLength(0);
    const data = {
      ...base,
      dayWindows: [{ specialistId: "hairA", day: "2026-12-13", start: 600, end: 720 }],
    };
    expect(findPlans(data, cut, { days: ["2026-12-13"] }).length).toBeGreaterThan(0);
  });

  it("are re-checked before booking", () => {
    const data = {
      ...base,
      dayWindows: [{ specialistId: "hairA", day: DAY, start: 840, end: 960 }],
    };
    const early = validatePlan(data, DAY, [
      { serviceId: "cut", specialistId: "hairA", start: 540 },
    ]);
    expect(early).toEqual({ ok: false, error: "hours" });
    expect(
      validatePlan(data, DAY, [{ serviceId: "cut", specialistId: "hairA", start: 840 }]).ok,
    ).toBe(true);
  });

  it("still respect time off on a date with its own hours", () => {
    const data = {
      ...base,
      dayWindows: [{ specialistId: "hairA", day: DAY, start: 840, end: 1020 }],
      // Time off arrives from get_busy_intervals as a busy interval.
      busy: [{ specialistId: "hairA", day: DAY, start: 840, end: 960 }],
    };
    const plans = findPlans(data, cut, { days: [DAY] });
    expect(plans.length).toBeGreaterThan(0);
    expect(Math.min(...plans.map((p) => p.start))).toBe(960);
    expect(
      validatePlan(data, DAY, [{ serviceId: "cut", specialistId: "hairA", start: 840 }]).ok,
    ).toBe(false);
  });
});

describe("time off with weekly hours", () => {
  it("is left out of the suggestions and refused at booking", () => {
    const data = { ...base, busy: [{ specialistId: "hairA", day: DAY, start: 540, end: 720 }] };
    const plans = findPlans(data, cut, { days: [DAY] });
    expect(plans.every((p) => p.start >= 720)).toBe(true);
    expect(
      validatePlan(data, DAY, [{ serviceId: "cut", specialistId: "hairA", start: 600 }]).ok,
    ).toBe(false);
  });

  it("of a whole day leaves no suggestion that day", () => {
    const data = { ...base, busy: [{ specialistId: "hairA", day: DAY, start: 0, end: 1440 }] };
    expect(findPlans(data, cut, { days: [DAY] })).toHaveLength(0);
  });
});

describe("without per-date hours", () => {
  it("behaves exactly as before", () => {
    const withEmpty = findPlans({ ...base, dayWindows: [] }, cut, { days: [DAY] });
    const without = findPlans(base, cut, { days: [DAY] });
    expect(withEmpty).toEqual(without);
  });
});
