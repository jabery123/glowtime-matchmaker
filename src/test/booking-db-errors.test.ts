import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { isCustomerOverlap, isSalonHoursViolation } from "@/lib/booking.server";

describe("database refusals shown to the user (BK-05, BK-03)", () => {
  it("maps only the salon-hours trigger to invalid", () => {
    expect(isSalonHoursViolation({ code: "23514", message: "outside salon opening hours" })).toBe(
      true,
    );
    expect(
      isSalonHoursViolation({
        code: "23514",
        message: 'violates check constraint "booking_items_check"',
      }),
    ).toBe(false);
    expect(isSalonHoursViolation({ code: "23P01", message: "outside salon opening hours" })).toBe(
      false,
    );
    expect(isSalonHoursViolation(null)).toBe(false);
  });
  it("tells a customer overlap apart from a taken slot", () => {
    expect(isCustomerOverlap({ code: "23P01", message: "customer booking overlap" })).toBe(true);
    expect(isCustomerOverlap({ code: "23P01", message: "station capacity reached" })).toBe(false);
    expect(
      isCustomerOverlap({ code: "23P01", message: "conflicting key value violates exclusion" }),
    ).toBe(false);
  });
});
