/** Customer booking helpers. Pure. */
import { z } from "zod";
import type { MyBooking } from "./registration.server";

export const MAX_BOOKING_SERVICES = 6;

/**
 * Input of an account booking: the plan only. Strict, so a name, phone or user id sent by the browser is
 * refused rather than silently used; the server takes those from the session and the profile.
 */
export const accountBookingInput = z
  .object({
    slug: z.string().min(1).max(60),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    items: z
      .array(
        z.object({
          serviceId: z.guid(),
          specialistId: z.guid(),
          start: z.number().int().min(0).max(1440),
        }),
      )
      .min(1)
      .max(MAX_BOOKING_SERVICES),
  })
  .strict();

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  confirmed: "ثبت‌شده",
  checked_in: "حاضر در سالن",
  in_progress: "در حال انجام",
  completed: "انجام‌شده",
  cancelled: "لغوشده",
  no_show: "عدم حضور",
};

const ACTIVE = new Set(["confirmed", "checked_in", "in_progress"]);

/** Upcoming = still active and not started (soonest first); everything else is past (newest first). */
export function splitBookings(bookings: MyBooking[]) {
  const upcoming = bookings
    .filter((b) => ACTIVE.has(b.status) && !b.isPast)
    .sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? 0) - (b.start ?? 0));
  const past = bookings.filter((b) => !upcoming.includes(b));
  return { upcoming, past };
}
