import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { findAccountByMobile } from "./account-lookup.server";
import { OFFER_LIMITS } from "./offer-rules";
import { cleanName, NAME_MAX, ZONES } from "./catalog-rules";
import { DAY_MINUTES, REASON_MAX, isValidDay } from "./schedule-rules";
import { cleanMobile } from "./registration-rules";
import { cleanEmail } from "./staff-rules";
import {
  listMySalons,
  loadStaff,
  loadWorkspace,
  saveStaffChange,
  saveWorkspaceChange,
} from "./staff.server";

const slug = z.string().min(1).max(60);
const mobile = z
  .string()
  .max(20)
  .transform((raw, ctx) => {
    const clean = cleanMobile(raw);
    if (clean === null) {
      ctx.addIssue({ code: "custom", message: "Not a mobile number" });
      return z.NEVER;
    }
    return clean;
  });
const id = z.guid();
const day = z.string().refine(isValidDay, "Invalid calendar date");
const minute = z.number().int().min(0).max(DAY_MINUTES);
const windows = z.array(z.object({ start: minute, end: minute })).max(6);
const within = (limit: { min: number; max: number }) =>
  z.number().int().min(limit.min).max(limit.max);
const offer = {
  duration: within(OFFER_LIMITS.duration),
  cleanup: within(OFFER_LIMITS.cleanup),
  price: within(OFFER_LIMITS.price),
  stationId: id.nullable(),
};
const name = z.string().transform((raw, ctx) => {
  const clean = cleanName(raw);
  if (clean === null) {
    ctx.addIssue({ code: "custom", message: `Name must be 1 to ${NAME_MAX} characters` });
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
const permissions = z.object({
  services: z.boolean(),
  define: z.boolean(),
  schedule: z.boolean(),
  timeOff: z.boolean(),
});

/** The signed-in user's verified email, as salon_members stores it. */
function callerEmail(claims: { email?: unknown }): string {
  return typeof claims.email === "string" ? claims.email.toLowerCase() : "";
}

/** Salons where the signed-in user is a manager or a specialist. */
export const getMyStaffSalons = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    listMySalons(context.supabase, callerEmail(context.claims), context.userId),
  );

/** Specialists with their sign-in access, and the salon's stations; null unless the caller manages the salon. */
export const getStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) =>
    loadStaff(context.supabase, data.slug, callerEmail(context.claims)),
  );

export const updateStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        change: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("grant"), specialistId: id, email, permissions }),
          z.object({ kind: z.literal("grantPhone"), specialistId: id, phone: mobile, permissions }),
          z.object({ kind: z.literal("permissions"), memberId: id, permissions }),
          z.object({ kind: z.literal("revoke"), memberId: id }),
          z.object({ kind: z.literal("addStation"), name, lineId: id.nullable() }),
          z.object({
            kind: z.literal("updateStation"),
            id,
            name,
            lineId: id.nullable(),
            active: z.boolean(),
          }),
        ]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    saveStaffChange(context.supabase, data.slug, callerEmail(context.claims), data.change, (m) =>
      findAccountByMobile(supabaseAdmin, supabaseAdmin.auth.admin, m),
    ),
  );

/** One specialist's services, hours for a month and time off; null when the caller may not see them. */
export const getWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ slug, specialistId: id, from: day, to: day, today: day }).parse(d),
  )
  .handler(async ({ data, context }) =>
    loadWorkspace(context.supabase, { ...data, email: callerEmail(context.claims) }),
  );

export const updateWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        specialistId: id,
        change: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("setOffer"), serviceId: id, ...offer }),
          z.object({ kind: z.literal("removeOffer"), offerId: id }),
          z.object({
            kind: z.literal("defineService"),
            lineId: id.nullable(),
            newLine: name.nullable(),
            name,
            zone: z.enum(ZONES),
            ...offer,
          }),
          z.object({ kind: z.literal("addStation"), name, lineId: id.nullable() }),
          z.object({
            kind: z.literal("setWeekday"),
            weekday: z.number().int().min(0).max(6),
            windows,
          }),
          z.object({ kind: z.literal("setDays"), days: z.array(day).min(1).max(31), windows }),
          z.object({ kind: z.literal("clearDays"), days: z.array(day).min(1).max(31) }),
          z.object({
            kind: z.literal("addTimeOff"),
            from: day,
            to: day,
            start: minute,
            end: minute,
            reason: z.string().max(REASON_MAX),
          }),
          z.object({ kind: z.literal("removeTimeOff"), id }),
        ]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    saveWorkspaceChange(context.supabase, {
      slug: data.slug,
      email: callerEmail(context.claims),
      specialistId: data.specialistId,
      change: data.change,
    }),
  );
