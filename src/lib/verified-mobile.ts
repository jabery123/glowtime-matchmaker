import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Product access requires a confirmed Supabase phone and a server-recorded trusted origin:
 * an existing native phone identity, a mobile sign-up completed by SalonOS, or a legacy account
 * whose email/OAuth identities were atomically retired.
 */
export const requireVerifiedMobile = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const { data, error } = await supabaseAdmin.rpc("mobile_identity_is_active", {
      _user: context.userId,
    });
    if (error) throw new Error("Unauthorized: mobile identity status could not be checked");
    if (data !== true) throw new Error("Forbidden: trusted verified mobile identity required");
    return next();
  });
