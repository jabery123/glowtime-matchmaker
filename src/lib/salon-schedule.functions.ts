import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DAY_MINUTES, REASON_MAX } from "./schedule-rules";
import { loadSalonSchedule, saveSalonScheduleChange } from "./salon-schedule.server";

const slug = z.string().min(1).max(60);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minute = z.number().int().min(0).max(DAY_MINUTES);

/** The salon's opening hours and upcoming holidays; null unless the caller manages the salon. */
export const getSalonSchedule = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, today: day }).parse(d))
  .handler(async ({ data, context }) => loadSalonSchedule(context.supabase, data.slug, data.today));

export const updateSalonSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug,
        change: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("enable"), enabled: z.boolean() }),
          z.object({
            kind: z.literal("setWeekday"),
            weekday: z.number().int().min(0).max(6),
            windows: z.array(z.object({ start: minute, end: minute })).max(6),
          }),
          z.object({
            kind: z.literal("addClosure"),
            from: day,
            to: day,
            start: minute,
            end: minute,
            reason: z.string().max(REASON_MAX),
          }),
          z.object({ kind: z.literal("removeClosure"), id: z.guid() }),
        ]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    saveSalonScheduleChange(context.supabase, data.slug, data.change),
  );
