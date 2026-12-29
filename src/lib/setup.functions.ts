import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadSalonSetup } from "./setup.server";

const slug = z.string().min(1).max(60);

/** The setup plan of one salon, or null when the caller does not manage it. */
export const getSalonSetup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadSalonSetup(context.supabase, data.slug));
