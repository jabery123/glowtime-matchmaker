import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { accountBookingInput, splitBookings } from "@/lib/customer-bookings";
import { cancelMyBooking, loadMyBookings, type MyBooking } from "@/lib/registration.server";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "@/routeTree.gen";

const ID = "f0000000-0000-0000-0000-000000000001";
const plan = {
  slug: "negar",
  day: "2026-12-20",
  items: [{ serviceId: ID, specialistId: ID, start: 600 }],
};

describe("account booking input", () => {
  it("accepts the plan alone", () => {
    expect(accountBookingInput.parse(plan)).toEqual(plan);
  });
  it.each([["customerUserId"], ["name"], ["phone"], ["customer_user_id"]])(
    "refuses a %s sent by the browser",
    (field) => {
      expect(() => accountBookingInput.parse({ ...plan, [field]: "x" })).toThrow();
    },
  );
});

const booking = (over: Partial<MyBooking>): MyBooking => ({
  id: "1",
  code: "AAAAAA",
  day: "2026-12-20",
  status: "confirmed",
  total: 1,
  start: 600,
  end: null,
  isPast: false,
  canCancel: true,
  cancelUntilMin: 120,
  salon: { name: "N", slug: "n", city: "", address: "", phone: "" },
  items: [],
  ...over,
});

describe("customer booking list", () => {
  it("puts active future visits under upcoming, soonest first, and the rest under past", () => {
    const later = booking({ id: "later", day: "2026-12-22" });
    const sooner = booking({ id: "sooner", day: "2026-12-21", start: 540 });
    const done = booking({ id: "done", status: "completed", isPast: true });
    const cancelled = booking({ id: "cancelled", status: "cancelled" });
    const { upcoming, past } = splitBookings([later, done, sooner, cancelled]);
    expect(upcoming.map((b) => b.id)).toEqual(["sooner", "later"]);
    expect(past.map((b) => b.id)).toEqual(["done", "cancelled"]);
  });

  it("reads the list through my_bookings (filtered by the session in the database)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          id: "1",
          code: "AAAAAA",
          day: "2026-12-20",
          status: "confirmed",
          total: 350000,
          start_min: 600,
          end_min: null,
          is_past: false,
          can_cancel: true,
          cancel_until_min: 120,
          salon_name: "N",
          salon_slug: "n",
          salon_city: "T",
          salon_address: "",
          salon_phone: "",
          items: [{ service: "کوتاهی", specialist: "مریم", start: 600, end: null, price: 350000 }],
        },
      ],
      error: null,
    });
    const list = await loadMyBookings({ rpc } as unknown as SupabaseClient<Database>);
    expect(rpc).toHaveBeenCalledWith("my_bookings");
    expect(list[0]).toMatchObject({ code: "AAAAAA", canCancel: true, salon: { city: "T" } });
  });

  it("does not hide a database error as an empty list", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST202", message: "x" } });
    await expect(loadMyBookings({ rpc } as unknown as SupabaseClient<Database>)).rejects.toThrow();
  });

  it("passes the database's cancellation answer through and nothing else", async () => {
    const answer = (data: unknown, error: unknown = null) =>
      ({ rpc: vi.fn().mockResolvedValue({ data, error }) }) as unknown as SupabaseClient<Database>;
    expect(await cancelMyBooking(answer("too_late"), ID)).toBe("too_late");
    expect(await cancelMyBooking(answer("cancelled"), ID)).toBe("cancelled");
    expect(await cancelMyBooking(answer("surprise"), ID)).toBe("failed");
    expect(await cancelMyBooking(answer(null, { message: "x" }), ID)).toBe("failed");
  });
});

describe("customer routes", () => {
  it("match the customer's booking page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/bookings").at(-1)?.routeId).toBe("/_authenticated/bookings");
  });
});
