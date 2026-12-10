import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { listManagedSalons, loadSalonSettings, saveSettingsChange } from "./panel.server";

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
  .handler(async ({ data, context }) => saveSettingsChange(context.supabase, data.slug, data.change));
