import { describe, expect, it } from "vitest";
import { computeSetup, type SetupSnapshot } from "@/lib/setup-status";

const empty: SetupSnapshot = {
  name: "",
  city: "",
  address: "",
  salonStatus: "draft",
  salonActive: false,
  slotStepMin: 0,
  cancelMinBefore: null,
  operatingHoursEnabled: false,
  salonHourDays: 0,
  activeLines: 0,
  activeServices: 0,
  servicesWithoutLine: 0,
  servicesWithoutSpecialist: 0,
  activeSpecialists: 0,
  offers: 0,
  offersWithoutPrice: 0,
  offersWithoutDuration: 0,
  specialistsWithoutOffer: 0,
  specialistsWithoutHours: 0,
  workHourWeekdays: 0,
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
  slotStepMin: 15,
  cancelMinBefore: 120,
  activeLines: 2,
  activeServices: 4,
  activeSpecialists: 2,
  offers: 6,
  workHourWeekdays: 6,
  memberCount: 1,
  servicesWithoutLine: 0,
  servicesWithoutSpecialist: 0,
  specialistsWithoutOffer: 0,
  specialistsWithoutHours: 0,
  offersWithoutPrice: 0,
  offersWithoutDuration: 0,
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

  it("does not require an address when the Phase 1 minimum is name and city", () => {
    const plan = computeSetup(ready);
    expect(byKey(plan, "base")?.status).toBe("done");
  });

  it("reports setup completion separately from central approval and activation", () => {
    const pending = computeSetup(ready);
    expect(pending.percent).toBe(100);
    expect(pending.setupComplete).toBe(true);
    expect(pending.approvedAndActive).toBe(false);
    expect(byKey(pending, "review")?.status).toBe("in_progress");
    expect(byKey(pending, "review")?.reason).toContain("تأیید");

    const approved = computeSetup({ ...ready, salonStatus: "approved", salonActive: true });
    expect(approved.percent).toBe(100);
    expect(approved.approvedAndActive).toBe(true);
    expect(byKey(approved, "review")?.status).toBe("done");
  });

  it("blocks services when their line is missing", () => {
    const plan = computeSetup({ ...ready, activeLines: 0 });
    expect(byKey(plan, "services")?.status).toBe("blocked");
    expect(byKey(plan, "services")?.dependsOn).toEqual(["lines"]);
    expect(plan.percent).toBeLessThan(100);
  });

  it("requires every active service and specialist to have an active offer", () => {
    const missingServiceOffer = computeSetup({ ...ready, servicesWithoutSpecialist: 1 });
    expect(byKey(missingServiceOffer, "offers")?.status).toBe("in_progress");

    const missingSpecialistOffer = computeSetup({ ...ready, specialistsWithoutOffer: 1 });
    expect(byKey(missingSpecialistOffer, "offers")?.status).toBe("in_progress");
    expect(missingSpecialistOffer.percent).toBeLessThan(100);
  });

  it("requires positive price and duration for every active offer", () => {
    expect(byKey(computeSetup({ ...ready, offersWithoutPrice: 1 }), "prices")?.status).toBe(
      "in_progress",
    );
    expect(
      byKey(computeSetup({ ...ready, offersWithoutDuration: 1 }), "prices")?.status,
    ).toBe("in_progress");
  });

  it("requires weekly hours for every active specialist", () => {
    const plan = computeSetup({ ...ready, specialistsWithoutHours: 1 });
    expect(byKey(plan, "specialist-hours")?.status).toBe("in_progress");
    expect(plan.percent).toBeLessThan(100);
  });

  it("does not confuse distinct weekdays with the number of specialists", () => {
    const plan = computeSetup({ ...ready, workHourWeekdays: 1 });
    expect(byKey(plan, "specialist-hours")?.status).toBe("done");
  });

  it("keeps optional steps out of the percentage and reports their actual state", () => {
    const plan = computeSetup({
      ...ready,
      stations: 0,
      dayOverrides: 0,
      timeOffCount: 0,
    });
    expect(plan.percent).toBe(100);
    expect(byKey(plan, "stations")?.required).toBe(false);
    expect(byKey(plan, "stations")?.status).toBe("incomplete");
    expect(byKey(plan, "time-off")?.status).toBe("incomplete");
  });

  it("does not count pending invitations as active membership", () => {
    const plan = computeSetup({ ...ready, memberCount: 0, pendingInvites: 2 });
    expect(byKey(plan, "members")?.status).toBe("in_progress");
    expect(plan.percent).toBeLessThan(100);
  });

  it("requires salon hours only when the switch is on", () => {
    const off = computeSetup(ready);
    expect(byKey(off, "salon-hours")?.required).toBe(false);

    const on = computeSetup({ ...ready, operatingHoursEnabled: true });
    expect(byKey(on, "salon-hours")?.required).toBe(true);
    expect(byKey(on, "salon-hours")?.status).toBe("incomplete");

    const filled = computeSetup({
      ...ready,
      operatingHoursEnabled: true,
      salonHourDays: 6,
    });
    expect(byKey(filled, "salon-hours")?.status).toBe("done");
  });

  it("requires a valid booking step and cancellation policy", () => {
    expect(byKey(computeSetup({ ...ready, slotStepMin: 0 }), "booking-rules")?.status).toBe(
      "incomplete",
    );
    expect(
      byKey(computeSetup({ ...ready, cancelMinBefore: null }), "booking-rules")?.status,
    ).toBe("incomplete");
  });
});
