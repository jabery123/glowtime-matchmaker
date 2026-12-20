import { describe, expect, it } from "vitest";
import { findPlans, suggest, validatePlan, type EngineData } from "@/lib/scheduling/engine";

// 2026-12-12 is a Saturday (weekday 6).
const DAY = "2026-12-12";
const base: EngineData = {
  step: 15,
  services: [
    { id: "cut", zone: "hair", parallel: true },
    { id: "color", zone: "hair", parallel: true },
    { id: "nails", zone: "hands", parallel: true },
    { id: "wax", zone: "body", parallel: false },
  ],
  offers: [
    { specialistId: "hairA", serviceId: "cut", duration: 45, cleanup: 15, price: 300 },
    { specialistId: "hairB", serviceId: "cut", duration: 60, cleanup: 0, price: 200 },
    { specialistId: "hairA", serviceId: "color", duration: 90, cleanup: 0, price: 900 },
    { specialistId: "nailA", serviceId: "nails", duration: 60, cleanup: 0, price: 400 },
    { specialistId: "bodyA", serviceId: "wax", duration: 60, cleanup: 0, price: 500 },
  ],
  windows: ["hairA", "hairB", "nailA", "bodyA"].map((specialistId) => ({
    specialistId,
    weekday: 6,
    start: 540,
    end: 1080,
  })),
  busy: [],
  parallelEnabled: true,
  soloSpecialists: [],
};
const any = (serviceId: string) => ({ serviceId, specialistId: null });
const overlap = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;

describe("smart booking", () => {
  it("runs nails and a haircut at the same time with two specialists", () => {
    const best = suggest(findPlans(base, [any("cut"), any("nails")], { days: [DAY] }))[0];
    expect(best?.start).toBe(540);
    expect(best?.end).toBe(600);
    expect(new Set(best?.items.map((i) => i.specialistId)).size).toBe(2);
  });

  it("never overlaps two services on the same part of the customer", () => {
    const plans = findPlans(base, [any("cut"), any("color")], { days: [DAY] });
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      const [a, b] = plan.items;
      expect(a && b && overlap(a, b)).toBe(false);
    }
  });

  it("never overlaps a service that cannot be combined, even on another zone", () => {
    const plans = findPlans(base, [any("wax"), any("nails")], { days: [DAY] });
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      const [a, b] = plan.items;
      expect(a && b && overlap(a, b)).toBe(false);
    }
  });

  it("keeps a specialist busy through cleanup time", () => {
    const data = { ...base, busy: [{ specialistId: "hairB", day: DAY, start: 0, end: 1440 }] };
    const plans = findPlans(data, [any("cut"), any("color")], { days: [DAY] });
    for (const plan of plans) {
      const cut = plan.items.find((i) => i.serviceId === "cut");
      const color = plan.items.find((i) => i.serviceId === "color");
      if (cut && color && cut.start < color.start)
        expect(color.start).toBeGreaterThanOrEqual(cut.end + 15);
    }
    expect(plans.length).toBeGreaterThan(0);
  });

  it("skips times a specialist is already booked", () => {
    const data = { ...base, busy: [{ specialistId: "nailA", day: DAY, start: 540, end: 660 }] };
    const plans = findPlans(data, [any("nails")], { days: [DAY] });
    expect(Math.min(...plans.map((p) => p.start))).toBe(660);
  });

  it("offers different start times and tags the cheapest visit", () => {
    const list = suggest(findPlans(base, [any("cut")], { days: [DAY] }));
    expect(new Set(list.map((p) => p.start)).size).toBeGreaterThan(2);
    const cheapest = list.find((p) => p.tags.includes("cheapest"));
    expect(cheapest?.total).toBe(200);
    expect(list.find((p) => p.tags.includes("soonest"))?.items[0]?.specialistId).toBe("hairA");
  });

  it("respects the specialist the customer chose", () => {
    const plans = findPlans(base, [{ serviceId: "cut", specialistId: "hairB" }], { days: [DAY] });
    expect(plans.every((p) => p.items[0]?.specialistId === "hairB")).toBe(true);
  });

  it("offers nothing on a closed day or before the allowed moment", () => {
    expect(findPlans(base, [any("cut")], { days: ["2026-12-11"] })).toEqual([]);
    const plans = findPlans(base, [any("cut")], {
      days: [DAY],
      notBefore: { day: DAY, minute: 700 },
    });
    expect(Math.min(...plans.map((p) => p.start))).toBe(705);
  });
});

describe("salon choices for simultaneous services", () => {
  const noOverlap = (data: EngineData) => {
    const plans = findPlans(data, [any("cut"), any("nails")], { days: [DAY] });
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      const [a, b] = plan.items;
      expect(a && b && overlap(a, b)).toBe(false);
    }
  };

  it("books everything one after another when the salon turns simultaneous services off", () => {
    noOverlap({ ...base, parallelEnabled: false });
  });

  it("never pairs a specialist the salon left out, as either of the two", () => {
    noOverlap({ ...base, soloSpecialists: ["nailA"] });
    const hairOut = { ...base, soloSpecialists: ["hairA", "hairB"] };
    noOverlap(hairOut);
    expect(
      validatePlan(hairOut, DAY, [
        { serviceId: "cut", specialistId: "hairB", start: 600 },
        { serviceId: "nails", specialistId: "nailA", start: 600 },
      ]),
    ).toEqual({ ok: false, error: "customer" });
  });

  it("still pairs the specialists who take part when a colleague is left out", () => {
    const data = { ...base, soloSpecialists: ["hairA"] };
    const best = suggest(findPlans(data, [any("cut"), any("nails")], { days: [DAY] })).find((p) =>
      p.tags.includes("shortest"),
    );
    const [a, b] = best?.items ?? [];
    expect(a && b && overlap(a, b)).toBe(true);
    expect(best?.items.some((i) => i.specialistId === "hairA")).toBe(false);
  });
});

describe("booking re-check", () => {
  it("accepts a free visit and returns the specialist's own price", () => {
    const result = validatePlan(base, DAY, [
      { serviceId: "cut", specialistId: "hairB", start: 600 },
    ]);
    expect(result.ok && result.plan.total).toBe(200);
  });

  it("rejects a taken slot, an overlap on the customer and a time outside working hours", () => {
    const taken = { ...base, busy: [{ specialistId: "hairB", day: DAY, start: 600, end: 660 }] };
    expect(
      validatePlan(taken, DAY, [{ serviceId: "cut", specialistId: "hairB", start: 630 }]),
    ).toEqual({
      ok: false,
      error: "specialist",
    });
    expect(
      validatePlan(base, DAY, [
        { serviceId: "cut", specialistId: "hairB", start: 600 },
        { serviceId: "color", specialistId: "hairA", start: 615 },
      ]),
    ).toEqual({ ok: false, error: "customer" });
    expect(
      validatePlan(base, DAY, [{ serviceId: "cut", specialistId: "hairB", start: 1050 }]),
    ).toEqual({
      ok: false,
      error: "hours",
    });
  });
});
