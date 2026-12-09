import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { listSalons, loadCatalog, placeBooking, searchSuggestions } from "./booking.server";
import { normalizePhone } from "./format";

const slug = z.string().min(1).max(60);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const getSalons = createServerFn({ method: "GET" }).handler(async () => listSalons());

export const getCatalog = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data }) => {
    const catalog = await loadCatalog(data.slug);
    if (!catalog) return null;
    const { windows: _windows, ...publicCatalog } = catalog;
    return publicCatalog;
  });

export const findSuggestions = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        slug,
        wanted: z
          .array(z.object({ serviceId: z.guid(), specialistId: z.guid().nullable() }))
          .min(1)
          .max(5),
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
          .array(z.object({ serviceId: z.guid(), specialistId: z.guid(), start: z.number().int().min(0).max(1440) }))
          .min(1)
          .max(5),
        name: z.string().trim().min(2).max(60),
        phone: z
          .string()
          .transform(normalizePhone)
          .refine((p) => /^09\d{9}$/.test(p)),
      })
      .parse(d),
  )
  .handler(async ({ data }) => placeBooking(data));
