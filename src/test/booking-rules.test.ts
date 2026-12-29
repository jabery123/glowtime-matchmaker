import { describe, expect, it } from "vitest";
import { findPlans, validatePlan, weekdayOf, type EngineData } from "@/lib/scheduling/engine";
import { canDeskBook } from "@/lib/desk-rules";
import { accountBookingInput, MAX_BOOKING_SERVICES } from "@/lib/customer-bookings";

const DAY = "2026-03-02";

function data(overrides: Partial<EngineData> = {}): EngineData {
  return {
    services: [{ id: "s1", zone: "hair", parallel: false }],
    offers: [{ specialistId: "p1", serviceId: "s1", duration: 30, cleanup: 0, price: 100000 }],
    windows: [{ specialistId: "p1", weekday: weekdayOf(DAY), start: 9 * 60, end: 11 * 60 }],
    busy: [],
    step: 15,
    parallelEnabled: false,
    soloSpecialists: [],
    ...overrides,
  };
}

describe("one-minute start precision", () => {
  it("offers minute-level starts when the legacy salon step is 15", () => {
    const plans = findPlans(data(), [{ serviceId: "s1", specialistId: "p1" }], {
      days: [DAY],
      startFrom: 9 * 60 + 15,
    });
    const starts = plans.map((p) => p.start);
    expect(starts).toContain(9 * 60 + 16);
    expect(starts).toContain(9 * 60 + 17);
  });
  it("offers minute-level starts when the legacy salon step is 30", () => {
    const plans = findPlans(data({ step: 30 }), [{ serviceId: "s1", specialistId: "p1" }], {
      days: [DAY],
      startFrom: 9 * 60 + 15,
    });
    const starts = plans.map((p) => p.start);
    expect(starts).toContain(9 * 60 + 16);
    expect(starts).toContain(9 * 60 + 16);
  });
  it("accepts any whole-minute start regardless of the legacy grid", () => {
    const checked = validatePlan(data(), DAY, [
      { serviceId: "s1", specialistId: "p1", start: 9 * 60 + 7 },
    ]);
    expect(checked.ok).toBe(true);
  });
  it("allows the next visit exactly at service duration plus specialist-service cleanup", () => {
    const offerData = data({
      offers: [{ specialistId: "p1", serviceId: "s1", duration: 20, cleanup: 5, price: 100000 }],
    });
    const previous = validatePlan(offerData, DAY, [
      { serviceId: "s1", specialistId: "p1", start: 10 * 60 },
    ]);
    expect(previous.ok).toBe(true);
    if (!previous.ok) return;
    const busyEnd = previous.plan.items[0]?.busyEnd;
    expect(busyEnd).toBe(10 * 60 + 25);
    if (busyEnd === undefined) return;
    const withPrevious = {
      ...offerData,
      busy: [{ specialistId: "p1", day: DAY, start: 10 * 60, end: busyEnd }],
    };
    expect(
      validatePlan(withPrevious, DAY, [{ serviceId: "s1", specialistId: "p1", start: busyEnd }]).ok,
    ).toBe(true);
    const tooEarly = validatePlan(withPrevious, DAY, [
      { serviceId: "s1", specialistId: "p1", start: busyEnd - 1 },
    ]);
    expect(tooEarly.ok).toBe(false);
    if (!tooEarly.ok) expect(tooEarly.error).toBe("specialist");
  });
  it("requires the specialist cleanup interval to fit inside the work window", () => {
    const shortWindow = data({
      windows: [{ specialistId: "p1", weekday: weekdayOf(DAY), start: 9 * 60, end: 10 * 60 + 25 }],
      offers: [{ specialistId: "p1", serviceId: "s1", duration: 20, cleanup: 5, price: 100000 }],
    });
    const checked = validatePlan(shortWindow, DAY, [
      { serviceId: "s1", specialistId: "p1", start: 10 * 60 + 4 },
    ]);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.error).toBe("hours");
  });
});
describe("multi-service visits", () => {
  const six: EngineData = {
    services: [1, 2, 3, 4, 5, 6].map((n) => ({ id: "s" + n, zone: "z" + n, parallel: false })),
    offers: [1, 2, 3, 4, 5, 6].map((n) => ({
      specialistId: "p" + n,
      serviceId: "s" + n,
      duration: 15,
      cleanup: 0,
      price: 100000,
    })),
    windows: [1, 2, 3, 4, 5, 6].map((n) => ({
      specialistId: "p" + n,
      weekday: weekdayOf(DAY),
      start: 9 * 60,
      end: 14 * 60,
    })),
    busy: [],
    step: 15,
    parallelEnabled: false,
    soloSpecialists: [],
  };

  it("finds a visit with six services and six specialists", () => {
    const wanted = [1, 2, 3, 4, 5, 6].map((n) => ({ serviceId: "s" + n, specialistId: "p" + n }));
    const plans = findPlans(six, wanted, { days: [DAY] });
    expect(plans.length).toBeGreaterThan(0);
    expect(plans[0]?.items).toHaveLength(6);
  });

  it("resolves a service with no preferred specialist", () => {
    const plans = findPlans(data(), [{ serviceId: "s1", specialistId: null }], { days: [DAY] });
    expect(plans[0]?.items[0]?.specialistId).toBe("p1");
  });

  it("refuses a second visit on the same specialist and time", () => {
    const busy: EngineData = data({
      busy: [{ specialistId: "p1", day: DAY, start: 9 * 60, end: 10 * 60 }],
    });
    const checked = validatePlan(busy, DAY, [
      { serviceId: "s1", specialistId: "p1", start: 9 * 60 },
    ]);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.error).toBe("specialist");
  });
});

describe("account booking service limit", () => {
  const item = (n: number) => ({
    serviceId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    specialistId: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    start: 9 * 60,
  });

  it("accepts six services and rejects a seventh for signed-in customers", () => {
    const base = { slug: "negar", day: DAY };
    const sixItems = Array.from({ length: 6 }, (_, i) => item(i + 1));
    const sevenItems = Array.from({ length: 7 }, (_, i) => item(i + 1));

    expect(MAX_BOOKING_SERVICES).toBe(6);
    expect(accountBookingInput.safeParse({ ...base, items: sixItems }).success).toBe(true);
    expect(accountBookingInput.safeParse({ ...base, items: sevenItems }).success).toBe(false);
  });
});

describe("front desk permission", () => {
  it("lets the owner, manager and receptionist book", () => {
    expect(canDeskBook("owner", false)).toBe(true);
    expect(canDeskBook("manager", false)).toBe(true);
    expect(canDeskBook("receptionist", false)).toBe(true);
  });

  it("refuses a specialist, a customer and a signed-out caller", () => {
    expect(canDeskBook("specialist", false)).toBe(false);
    expect(canDeskBook(null, false)).toBe(false);
    expect(canDeskBook("user", false)).toBe(false);
  });

  it("lets a platform admin book", () => {
    expect(canDeskBook(null, true)).toBe(true);
  });
});
