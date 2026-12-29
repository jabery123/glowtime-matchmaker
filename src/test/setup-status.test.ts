import { describe, expect, it } from "vitest";
import { computeSetup, type SetupSnapshot } from "@/lib/setup-status";

const empty: SetupSnapshot = {
  name: "",
  city: "",
  address: "",
  slotStepMin: 0,
  cancelMinBefore: null,
  operatingHoursEnabled: false,
  salonHourDays: 0,
  activeLines: 0,
  activeServices: 0,
  servicesWithoutLine: 0,
  activeSpecialists: 0,
  offers: 0,
  offersWithoutPrice: 0,
  specialistsWithoutOffer: 0,
  specialistsWithoutHours: 0,
  workHourDays: 0,
  dayOverrides: 0,
  timeOffCount: 0,
  stations: 0,
  memberCount: 0,
  pendingInvites: 0,
};

const ready: SetupSnapshot = {
  ...empty,
  name: "سالن نگار",
  city: "تبریز",
  address: "خیابان امام",
  slotStepMin: 15,
  cancelMinBefore: 120,
  activeLines: 2,
  activeServices: 4,
  activeSpecialists: 2,
  offers: 6,
  workHourDays: 2,
  memberCount: 1,
};

const byKey = (plan: ReturnType<typeof computeSetup>, key: string) =>
  plan.steps.find((step) => step.key === key);

describe("computeSetup", () => {
  it("starts at zero with no rows and marks the base step incomplete", () => {
    const plan = computeSetup(empty);
    expect(plan.percent).toBe(0);
    expect(plan.doneRequired).toBe(0);
    expect(byKey(plan, "base")?.status).toBe("incomplete");
    expect(byKey(plan, "review")?.status).toBe("incomplete");
  });

  it("reports a fully configured salon as ready", () => {
    const plan = computeSetup(ready);
    expect(plan.percent).toBe(100);
    expect(byKey(plan, "review")?.status).toBe("done");
    expect(plan.blockedRequired).toBe(0);
  });

  it("blocks a step whose dependency is incomplete", () => {
    const plan = computeSetup({ ...ready, activeLines: 0 });
    expect(byKey(plan, "services")?.status).toBe("blocked");
    expect(byKey(plan, "services")?.dependsOn).toEqual(["lines"]);
    expect(plan.percent).toBeLessThan(100);
  });

  it("counts a specialist without an offer as in progress, not done", () => {
    const plan = computeSetup({ ...ready, specialistsWithoutOffer: 1 });
    expect(byKey(plan, "offers")?.status).toBe("in_progress");
    expect(byKey(plan, "prices")?.status).toBe("done");
    expect(plan.percent).toBeLessThan(100);
  });

  it("keeps optional steps out of the percentage", () => {
    const plan = computeSetup({ ...ready, stations: 0, dayOverrides: 0, timeOffCount: 0 });
    expect(plan.percent).toBe(100);
    expect(byKey(plan, "stations")?.required).toBe(false);
    expect(byKey(plan, "stations")?.status).toBe("incomplete");
  });

  it("requires salon hours only when the switch is on", () => {
    const off = computeSetup(ready);
    expect(byKey(off, "salon-hours")?.required).toBe(false);
    const on = computeSetup({ ...ready, operatingHoursEnabled: true });
    expect(byKey(on, "salon-hours")?.required).toBe(true);
    expect(byKey(on, "salon-hours")?.status).toBe("incomplete");
    const filled = computeSetup({ ...ready, operatingHoursEnabled: true, salonHourDays: 6 });
    expect(byKey(filled, "salon-hours")?.status).toBe("done");
  });
});
