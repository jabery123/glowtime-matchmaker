import { describe, expect, it } from "vitest";
import { canChangeStatus, nextStatuses } from "@/lib/booking-status";

describe("booking status changes", () => {
  it("lets a confirmed visit be checked in, cancelled or marked as no-show", () => {
    expect([...nextStatuses("confirmed")].sort()).toEqual(["cancelled", "checked_in", "no_show"]);
  });

  it("keeps finished, cancelled and no-show visits final", () => {
    expect(nextStatuses("completed")).toEqual([]);
    expect(nextStatuses("cancelled")).toEqual([]);
    expect(nextStatuses("no_show")).toEqual([]);
    expect(canChangeStatus("cancelled", "confirmed")).toBe(false);
  });

  it("does not cancel a visit that is already in progress", () => {
    expect(canChangeStatus("in_progress", "cancelled")).toBe(false);
    expect(canChangeStatus("in_progress", "completed")).toBe(true);
  });
});
