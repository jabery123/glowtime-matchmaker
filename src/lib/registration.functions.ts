import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { placeCustomerBooking } from "./booking.server";
import { accountBookingInput } from "./customer-bookings";
import {
  bookingProfileGaps,
  cleanMobile,
  cleanPersonName,
  REVIEW_ACTIONS,
  SALON_COLUMNS,
  SALON_STATUSES,
} from "./registration-rules";
import {
  adminEdit,
  adminOverview,
  adminReview,
  adminSalon,
  cancelMyBooking,
  inviteMember,
  loadAccount,
  loadMyBookings,
  loadOnboarding,
  registerSalon,
  respondToInvitation,
  saveOnboarding,
  saveProfile,
  submitOnboarding,
} from "./registration.server";
import { cleanEmail } from "./staff-rules";

const slug = z.string().min(1).max(60);
const id = z.guid();
const personName = z.string().transform((raw, ctx) => {
  const clean = cleanPersonName(raw);
  if (clean === null) {
    ctx.addIssue({ code: "custom", message: "Name must be 2 to 80 characters" });
    return z.NEVER;
  }
  return clean;
});
const mobile = z.string().transform((raw, ctx) => {
  const clean = cleanMobile(raw);
  if (clean === null) {
    ctx.addIssue({ code: "custom", message: "Not a mobile number" });
    return z.NEVER;
  }
  return clean;
});
const optionalMobile = z
  .string()
  .max(20)
  .transform((raw, ctx) => {
    if (raw.trim() === "") return "";
    const clean = cleanMobile(raw);
    if (clean === null) {
      ctx.addIssue({ code: "custom", message: "Not a mobile number" });
      return z.NEVER;
    }
    return clean;
  });
const email = z.string().transform((raw, ctx) => {
  const clean = cleanEmail(raw);
  if (clean === null) {
    ctx.addIssue({ code: "custom", message: "Not an email address" });
    return z.NEVER;
  }
  return clean;
});
const salonFields = z
  .partialRecord(z.enum(SALON_COLUMNS), z.string().max(1000))
  .transform((r) => r as Record<string, string>);
const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{1,40}$/);
const values = z.record(
  fieldKey,
  z.object({ value: z.string().max(2000), files: z.array(z.string().max(300)).max(10) }),
);

const me = (context: { userId: string; claims: { email?: unknown } }) => ({
  id: context.userId,
  email: typeof context.claims.email === "string" ? context.claims.email : "",
});

/** Profile, invitations addressed to me, and whether I am a platform admin. */
export const getMyAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadAccount(context.supabase, me(context)));

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fullName: personName, phone: mobile }).parse(d))
  .handler(async ({ data, context }) => saveProfile(context.supabase, context.userId, data));

export const answerInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ memberId: id, accept: z.boolean() }).parse(d))
  .handler(async ({ data, context }) =>
    respondToInvitation(context.supabase, data.memberId, data.accept),
  );

export const createSalon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        name: z.string().trim().min(2).max(80),
        city: z.string().trim().max(60),
        ownerName: z.string().trim().max(80),
        ownerMobile: optionalMobile,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => registerSalon(context.supabase, data));

export const getOnboarding = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadOnboarding(context.supabase, data.slug));

export const updateOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, fields: salonFields, values }).parse(d))
  .handler(async ({ data, context }) =>
    saveOnboarding(context.supabase, data.slug, { fields: data.fields, values: data.values }),
  );

export const sendForReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => submitOnboarding(context.supabase, data.slug));

export const inviteSalonMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        email,
        role: z.enum(["manager", "specialist"]),
        specialistId: id.nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => inviteMember(context.supabase, data));

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ status: z.enum(SALON_STATUSES).nullable(), search: z.string().max(60) }).parse(d),
  )
  .handler(async ({ data, context }) => adminOverview(context.supabase, data));

export const getAdminSalon = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ salonId: id }).parse(d))
  .handler(async ({ data, context }) => adminSalon(context.supabase, data.salonId));

export const reviewSalon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ salonId: id, action: z.enum(REVIEW_ACTIONS), note: z.string().trim().max(1000) })
      .parse(d),
  )
  .handler(async ({ data, context }) => adminReview(context.supabase, data));

export const editSalonAsAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        salonId: id,
        fields: salonFields,
        reviews: z.record(fieldKey, z.enum(["pending", "accepted", "rejected"])),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => adminEdit(context.supabase, data));

export const getMyBookings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadMyBookings(context.supabase));

/** Cancels one of the signed-in customer's own bookings, under the salon's cancellation rule. */
export const cancelBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ bookingId: id }).parse(d))
  .handler(async ({ data, context }) => cancelMyBooking(context.supabase, data.bookingId));

/**
 * Booking as a signed-in customer: there is no name, phone or user id in the input. The user id is the
 * verified session's; the database takes name and mobile from that user's profile and links the booking.
 * Refused until the profile has them.
 */
export const createMyBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => accountBookingInput.parse(d))
  .handler(async ({ data, context }) => {
    const account = await loadAccount(context.supabase, me(context));
    const gaps = bookingProfileGaps(account.profile, account.requireVerifiedPhone);
    if (!account.ready || gaps.length > 0)
      return { ok: false as const, reason: "profile" as const };
    return placeCustomerBooking({ ...data, userId: context.userId });
  });
