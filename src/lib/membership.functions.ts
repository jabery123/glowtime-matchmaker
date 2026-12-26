import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { findAccountByMobile } from "./account-lookup.server";
import { memberChange } from "./membership-rules";
import { loadMembers, saveMemberChange } from "./membership.server";

const slug = z.string().min(1).max(60);

export const getSalonMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadMembers(context.supabase, data.slug));

export const changeSalonMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, change: memberChange }).strict().parse(d))
  .handler(async ({ data, context }) =>
    saveMemberChange(context.supabase, data.slug, data.change, (mobile) =>
      findAccountByMobile(supabaseAdmin, supabaseAdmin.auth.admin, mobile),
    ),
  );
