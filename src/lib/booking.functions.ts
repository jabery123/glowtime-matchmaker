import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { listSalons, loadCatalog, placeBooking, searchSuggestions } from "./booking.server";
import { canDeskBook } from "./desk-rules";
import { normalizePhone } from "./format";

const slug = z.string().min(1).max(60);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/**
 * One visit may hold six services. The engine tries every order of the chosen services,
 * so the search cost grows factorially: six is the documented technical limit, not a
 * product cap of five.
 */
const MAX_SERVICES = 6;

export const getSalons = createServerFn({ method: "GET" }).handler(async () => listSalons());

export const getCatalog = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data }) => {
    const catalog = await loadCatalog(data.slug);
    if (!catalog) return null;
    const { windows: _windows, offers, ...publicCatalog } = catalog;
    // A salon may keep service durations to itself: then they never leave the server.
    const show = catalog.salon.showDurations;
    return {
      ...publicCatalog,
      offers: offers.map((o) => ({
        specialistId: o.specialistId,
        serviceId: o.serviceId,
        price: o.price,
        duration: show ? o.duration : null,
      })),
    };
  });

export const findSuggestions = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        slug,
        wanted: z
          .array(z.object({ serviceId: z.guid(), specialistId: z.guid().nullable() }))
          .min(1)
          .max(MAX_SERVICES),
        day: day.nullable(),
        period: z.enum(["any", "morning", "afternoon", "evening"]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => searchSuggestions(data));

export const createBooking = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        slug,
        day,
        items: z
          .array(
            z.object({
              serviceId: z.guid(),
              specialistId: z.guid(),
              start: z.number().int().min(0).max(1440),
            }),
          )
          .min(1)
          .max(MAX_SERVICES),
        name: z.string().trim().min(2).max(60),
        phone: z
          .string()
          .transform(normalizePhone)
          .refine((p) => /^09\d{9}$/.test(p)),
      })
      .parse(d),
  )
  .handler(async ({ data }) => placeBooking(data));

/**
 * A walk-in or phone booking taken by the salon's front desk. The caller must work this
 * salon; the visit is validated and written by the same engine and the same
 * create_booking function as an online booking.
 */
export const createDeskBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        day,
        items: z
          .array(
            z.object({
              serviceId: z.guid(),
              specialistId: z.guid(),
              start: z.number().int().min(0).max(1440),
            }),
          )
          .min(1)
          .max(MAX_SERVICES),
        name: z.string().trim().min(2).max(60),
        phone: z
          .string()
          .transform(normalizePhone)
          .refine((p) => /^09\d{9}$/.test(p)),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: salon, error } = await context.supabase
      .from("salons")
      .select("id")
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) {
      console.error(error);
      return { ok: false as const, reason: "failed" as const };
    }
    if (!salon) return { ok: false as const, reason: "invalid" as const };
    // The front desk of this salon only: hiding the button is not the check.
    const [role, admin] = await Promise.all([
      context.supabase.rpc("my_salon_role", { _salon: salon.id }),
      context.supabase.rpc("is_platform_admin"),
    ]);
    if (role.error || admin.error) {
      console.error(role.error ?? admin.error);
      return { ok: false as const, reason: "failed" as const };
    }
    if (!canDeskBook(role.data, admin.data === true)) {
      return { ok: false as const, reason: "forbidden" as const };
    }
    return placeBooking({
      slug: data.slug,
      day: data.day,
      items: data.items,
      name: data.name,
      phone: data.phone,
    });
  });
