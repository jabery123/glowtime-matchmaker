/**
 * Finds the account that signs in with a mobile number. The profile number is only a hint (anyone
 * can type any number there); the match is confirmed against the number Supabase Auth signs the
 * account in with, which Auth keeps unique. Server only: uses the service role for the lookup.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { AuthAdmin } from "./account.server";
import { fromAuthPhone } from "./phone-auth";

export async function findAccountByMobile(
  service: SupabaseClient<Database>,
  admin: Pick<AuthAdmin, "getUserById">,
  mobile: string,
): Promise<string | null> {
  const candidates = await service.from("profiles").select("user_id").eq("phone", mobile).limit(20);
  if (candidates.error) {
    console.error(candidates.error);
    throw new Error("Could not look up the account");
  }
  for (const c of candidates.data) {
    const found = await admin.getUserById(c.user_id);
    if (found.data.user && fromAuthPhone(found.data.user.phone) === mobile)
      return found.data.user.id;
  }
  return null;
}
