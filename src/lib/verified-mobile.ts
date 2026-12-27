import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Every product server function: a signed-in account whose mobile Supabase Auth has verified.
 * profiles.phone_verified_at is written only from Supabase Auth (0019 trigger), never by the user, so
 * an older email / Google account that has not moved to a verified mobile is refused here until it
 * does (/auth/verify-mobile). Only the mobile-move functions use requireSupabaseAuth directly.
 */
export const requireVerifiedMobile = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("phone_verified_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Unauthorized: account check failed");
    if (!data?.phone_verified_at) throw new Error("Forbidden: verified mobile required");
    return next();
  });
