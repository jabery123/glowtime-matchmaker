import { describe, expect, it } from "vitest";
import { findPlans, suggest, validatePlan, type EngineData } from "@/lib/scheduling/engine";
import { clipToOpen, openIntervals } from "@/lib/scheduling/open-hours";
import { closureProblem } from "@/lib/salon-schedule.server";

// 2026-12-12 is a Saturday (weekday 6), 2026-12-13 a Sunday (weekday 0).
const SAT = "2026-12-12";
const SUN = "2026-12-13";
const base: EngineData = {
  step: 15,
  services: [
    { id: "cut", zone: "hair", parallel: true },
    { id: "nails", zone: "hands", parallel: true },
  ],
  offers: [
    { specialistId: "hairA", serviceId: "cut", duration: 45, cleanup: 15, price: 300 },
    { specialistId: "nailA", serviceId: "nails", duration: 60, cleanup: 0, price: 400 },
  ],
  windows: ["hairA", "nailA"].flatMap((specialistId) =>
    [6, 0].map((weekday) => ({ specialistId, weekday, start: 480, end: 1200 })),
  ),
  busy: [],
  parallelEnabled: true,
  soloSpecialists: [],
};
// Salon: Saturday 9:00-13:00 and 15:00-19:00; Sunday closed.
const salonHours = [
  { weekday: 6, start: 540, end: 780 },
  { weekday: 6, start: 900, end: 1140 },
];
const any = (serviceId: string) => ({ serviceId, specialistId: null });
const starts = (data: EngineData, day = SAT, wanted = [any("cut")]) =>
  findPlans(data, wanted, { days: [day] }).map((p) => p.start);
const cutAt = (start: number) => [{ serviceId: "cut", specialistId: "hairA", start }];

describe("salon operating schedule in the engine", () => {
  it("1. normal working day: visits only inside the salon's hours", () => {
    const all = starts({ ...base, salonHours });
    expect(all.length).toBeGreaterThan(0);
    expect(Math.min(...all)).toBe(540);
    expect(all.every((s) => (s >= 540 && s + 45 <= 780) || (s >= 900 && s + 45 <= 1140))).toBe(
      true,
    );
  });

  it("without salon hours the specialists' own hours apply, as before", () => {
    expect(Math.min(...starts(base))).toBe(480);
    expect(Math.min(...starts({ ...base, salonHours: null }))).toBe(480);
  });

  it("2. a weekday without salon windows is closed", () => {
    expect(starts({ ...base, salonHours }, SUN)).toEqual([]);
    expect(validatePlan({ ...base, salonHours }, SUN, cutAt(600)).ok).toBe(false);
  });

  it("3. several windows a day: nothing across the break", () => {
    const all = starts({ ...base, salonHours });
    expect(all.some((s) => s >= 900)).toBe(true);
    expect(all.some((s) => s + 45 > 780 && s < 900)).toBe(false);
    expect(validatePlan({ ...base, salonHours }, SAT, cutAt(750))).toEqual({
      ok: false,
      error: "hours",
    });
  });

  it("4. specialist hours are clipped to the salon's hours", () => {
    const data: EngineData = {
      ...base,
      salonHours,
      windows: [
        { specialistId: "hairA", weekday: 6, start: 600, end: 700 },
        { specialistId: "nailA", weekday: 6, start: 480, end: 1200 },
      ],
    };
    const plans = findPlans(data, [{ serviceId: "cut", specialistId: "hairA" }], { days: [SAT] });
    expect(plans.every((p) => p.start >= 600 && p.end <= 700)).toBe(true);
    expect(validatePlan(data, SAT, cutAt(480)).ok).toBe(false);
  });

  it("5. full-day leave leaves the specialist nothing that day", () => {
    const data = {
      ...base,
      salonHours,
      busy: [{ specialistId: "hairA", day: SAT, start: 0, end: 1440 }],
    };
    expect(starts(data)).toEqual([]);
  });

  it("6. partial leave blocks only those hours", () => {
    const data = {
      ...base,
      salonHours,
      busy: [{ specialistId: "hairA", day: SAT, start: 540, end: 720 }],
    };
    const all = starts(data);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((s) => s >= 720)).toBe(true);
    expect(validatePlan(data, SAT, cutAt(600))).toEqual({ ok: false, error: "specialist" });
  });

  it("7. salon-wide holidays close the salon for everyone, even with hours off", () => {
    const closures = [{ day: SAT, start: 0, end: 1440 }];
    expect(starts({ ...base, salonHours, closures })).toEqual([]);
    expect(starts({ ...base, closures })).toEqual([]);
    expect(starts({ ...base, closures }, SUN).length).toBeGreaterThan(0);
    const part = [{ day: SAT, start: 900, end: 1140 }];
    expect(starts({ ...base, salonHours, closures: part }).every((s) => s + 45 <= 780)).toBe(true);
  });

  it("8. a booking outside operating hours is refused on revalidation", () => {
    const data = { ...base, salonHours };
    expect(validatePlan(data, SAT, cutAt(1110))).toEqual({ ok: false, error: "hours" });
    expect(validatePlan(data, SAT, cutAt(495))).toEqual({ ok: false, error: "hours" });
    expect(validatePlan(data, SAT, cutAt(540)).ok).toBe(true);
  });

  it("10. parallel services still run together inside the salon's hours, around existing bookings", () => {
    const data: EngineData = {
      ...base,
      salonHours,
      busy: [{ specialistId: "hairA", day: SAT, start: 540, end: 600 }],
    };
    const plans = findPlans(data, [any("cut"), any("nails")], { days: [SAT] });
    const together = plans.filter((p) => {
      const [x, y] = p.items;
      return x!.start < y!.end && y!.start < x!.end;
    });
    expect(together.length).toBeGreaterThan(0);
    for (const p of plans) {
      expect(p.items.find((i) => i.specialistId === "hairA")!.start).toBeGreaterThanOrEqual(600);
      expect(
        p.items.every((i) => (i.start >= 540 && i.end <= 780) || (i.start >= 900 && i.end <= 1140)),
      ).toBe(true);
    }
    expect(suggest(plans).length).toBeGreaterThan(0);
  });
});

describe("open-hours helpers", () => {
  it("subtracts closures and clips windows", () => {
    const open = openIntervals(SAT, 6, salonHours, [{ day: SAT, start: 600, end: 660 }]);
    expect(open).toEqual([
      { start: 540, end: 600 },
      { start: 660, end: 780 },
      { start: 900, end: 1140 },
    ]);
    expect(clipToOpen([{ start: 500, end: 700 }], open)).toEqual([
      { start: 540, end: 600 },
      { start: 660, end: 700 },
    ]);
  });

  it("checks closures like the database does", () => {
    const ok = { from: SAT, to: SUN, start: 0, end: 1440, reason: "" };
    expect(closureProblem(ok)).toBeNull();
    expect(closureProblem({ ...ok, to: "2026-12-01" })).toBe("dates");
    expect(closureProblem({ ...ok, start: 600, end: 600 })).toBe("hours");
    expect(closureProblem({ ...ok, to: "2028-01-01" })).toBe("too_long");
  });
});
