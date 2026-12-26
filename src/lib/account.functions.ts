import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { findAccountByMobile } from "./account-lookup.server";
import { addLoginMobile, adminSetTemporaryPassword } from "./account.server";
import { fromAuthPhone } from "./phone-auth";
import { cleanMobile } from "./registration-rules";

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
const loginPhone = (claims: { phone?: unknown }) =>
  fromAuthPhone(typeof claims.phone === "string" ? claims.phone : null);

/** Older email / Google / Lovable accounts: add a mobile to sign in with. */
export const addMyLoginMobile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phone: mobile }).parse(d))
  .handler(async ({ data, context }) =>
    addLoginMobile(
      context.supabase,
      supabaseAdmin.auth.admin,
      { id: context.userId, phone: loginPhone(context.claims) },
      data.phone,
      (m) => findAccountByMobile(supabaseAdmin, supabaseAdmin.auth.admin, m),
    ),
  );

/** Platform admins: a temporary password for a mobile account (no SMS recovery yet). */
export const setTemporaryPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phone: mobile }).parse(d))
  .handler(async ({ data, context }) =>
    adminSetTemporaryPassword(
      context.supabase,
      supabaseAdmin,
      supabaseAdmin.auth.admin,
      context.userId,
      data.phone,
    ),
  );
