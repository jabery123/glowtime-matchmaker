import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BOOKING_STATUSES } from "./booking-status";
import { OFFER_LIMITS } from "./offer-rules";
import { cleanName, NAME_MAX, ZONES } from "./catalog-rules";
import {
  changeBookingStatus,
  listManagedSalons,
  loadDayBookings,
  loadSalonCatalog,
  loadSalonOffers,
  loadSalonSettings,
  saveCatalogChange,
  saveOffer,
  saveSettingsChange,
} from "./panel.server";

const slug = z.string().min(1).max(60);

/** Salons the signed-in user manages. */
export const getMySalons = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => listManagedSalons(context.supabase));

/** Settings of one salon, or null when the caller does not manage it. */
export const getSalonSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadSalonSettings(context.supabase, data.slug));

export const updateSalonSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        change: z.discriminatedUnion("target", [
          z.object({
            target: z.literal("salon"),
            field: z.enum(["parallelEnabled", "showDurations"]),
            value: z.boolean(),
          }),
          z.object({ target: z.enum(["service", "specialist"]), id: z.guid(), value: z.boolean() }),
        ]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    saveSettingsChange(context.supabase, data.slug, data.change),
  );

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One day's visits of a salon, or null when the caller does not manage it. */
export const getDayBookings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, day }).parse(d))
  .handler(async ({ data, context }) => loadDayBookings(context.supabase, data.slug, data.day));

export const setBookingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ slug, bookingId: z.guid(), status: z.enum(BOOKING_STATUSES) }).parse(d),
  )
  .handler(async ({ data, context }) =>
    changeBookingStatus(context.supabase, data.slug, data.bookingId, data.status),
  );

/** Duration, cleanup and price of every specialist's services, or null when the caller does not manage the salon. */
export const getSalonOffers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadSalonOffers(context.supabase, data.slug));

const within = (limit: { min: number; max: number }) =>
  z.number().int().min(limit.min).max(limit.max);

export const updateOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        offerId: z.guid(),
        duration: within(OFFER_LIMITS.duration),
        cleanup: within(OFFER_LIMITS.cleanup),
        price: within(OFFER_LIMITS.price),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    saveOffer(context.supabase, data.slug, data.offerId, {
      duration: data.duration,
      cleanup: data.cleanup,
      price: data.price,
    }),
  );

/** Lines, services, specialists and what each offers, switched-off items included; null when the caller does not manage the salon. */
export const getSalonCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadSalonCatalog(context.supabase, data.slug));

const name = z.string().transform((raw, ctx) => {
  const clean = cleanName(raw);
  if (clean === null) {
    ctx.addIssue({ code: "custom", message: "Name must be 1 to 60 characters" });
    return z.NEVER;
  }
  return clean;
});
const title = z.string().trim().max(NAME_MAX);
const zone = z.enum(ZONES);
const id = z.guid();
const active = z.boolean();

export const updateCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        change: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("addLine"), name }),
          z.object({ kind: z.literal("updateLine"), id, name, active }),
          z.object({ kind: z.literal("addService"), lineId: id, name, zone }),
          z.object({ kind: z.literal("updateService"), id, name, zone, active }),
          z.object({ kind: z.literal("addSpecialist"), name, title }),
          z.object({ kind: z.literal("updateSpecialist"), id, name, title, active }),
          z.object({
            kind: z.literal("addOffer"),
            specialistId: id,
            serviceId: id,
            duration: within(OFFER_LIMITS.duration),
            cleanup: within(OFFER_LIMITS.cleanup),
            price: within(OFFER_LIMITS.price),
          }),
          z.object({ kind: z.literal("removeOffer"), offerId: id }),
        ]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    saveCatalogChange(context.supabase, data.slug, data.change),
  );
