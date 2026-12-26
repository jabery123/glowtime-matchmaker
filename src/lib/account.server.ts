/**
 * Account identity changes that only Supabase Auth's admin API can make. Each one first checks the
 * caller with their own client (session, platform-admin flag); the service role is used only for
 * the Auth change itself, on the server.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { findAccountByMobile } from "./account-lookup.server";
import { toAuthPhone } from "./phone-auth";

type Db = SupabaseClient<Database>;
/** The slice of `supabaseAdmin.auth.admin` used here (tests pass a stand-in). */
export interface AuthAdmin {
  updateUserById(
    id: string,
    attrs: { phone?: string; phone_confirm?: boolean; password?: string },
  ): Promise<{
    error: { message: string; code?: string | undefined; status?: number | undefined } | null;
  }>;
  getUserById(
    id: string,
  ): Promise<{ data: { user: { id: string; phone?: string | null } | null }; error: unknown }>;
}

export type AccountResult =
  { ok: true } | { ok: false; reason: "taken" | "invalid" | "forbidden" | "failed" };

// GoTrue answers "phone_exists" on sign-up but a raw unique violation on users_phone_key from the
// admin update (seen on staging, 2026-12-26), so both count as taken.
const isTaken = (e: { message: string; code?: string | undefined }) =>
  e.code === "phone_exists" ||
  e.code === "23505" ||
  /already (been )?registered|already exists|phone_exists|users_phone_key|duplicate key/i.test(
    e.message,
  );

/**
 * Adds a sign-in mobile to an account that has none yet (an older email, Google or Lovable account),
 * so it can sign in with mobile + password too. Supabase Auth keeps one account per number, so a
 * number that already signs in elsewhere is refused and two accounts never merge. The number counts
 * as unverified (profiles.phone_verified_at stays empty) until a real check exists.
 */
export async function addLoginMobile(
  db: Db,
  admin: AuthAdmin,
  me: { id: string; phone: string | null },
  mobile: string,
  /** The account that already signs in with this number, if any (account-lookup.server). */
  signsInWith: (mobile: string) => Promise<string | null> = async () => null,
): Promise<AccountResult> {
  if (me.phone) return { ok: false, reason: "invalid" }; // changing a sign-in number needs a real check
  const owner = await signsInWith(mobile);
  if (owner && owner !== me.id) return { ok: false, reason: "taken" };
  const { error } = await admin.updateUserById(me.id, {
    phone: toAuthPhone(mobile),
    phone_confirm: true,
  });
  if (error) {
    // Supabase's admin update reports a number held by another account only as a generic
    // "Error updating user" (staging, 2026-12-26); Auth's unique number is what refused it.
    if (isTaken(error) || (await signsInWith(mobile))) return { ok: false, reason: "taken" };
    console.error("[account] add mobile failed", error.message);
    return { ok: false, reason: "failed" };
  }
  const existing = await db.from("profiles").select("user_id").eq("user_id", me.id).maybeSingle();
  if (existing.error) {
    console.error(existing.error);
    return { ok: false, reason: "failed" };
  }
  const saved = existing.data
    ? await db.from("profiles").update({ phone: mobile }).eq("user_id", me.id)
    : await db.from("profiles").insert({ user_id: me.id, phone: mobile });
  if (saved.error) {
    console.error(saved.error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true };
}

/** A temporary password: 12 characters from an unambiguous alphabet, from the platform's CSPRNG. */
export function temporaryPassword(
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(random(12), (b) => alphabet[b % alphabet.length]).join("");
}

/**
 * Platform admin only: gives a mobile account a temporary password (there is no SMS recovery in the
 * test phase). The account is found by its Supabase Auth sign-in number, never by the editable
 * profile number alone, and the action is written to admin_audit_log.
 */
export async function adminSetTemporaryPassword(
  db: Db,
  service: Db,
  admin: AuthAdmin,
  actorId: string,
  mobile: string,
): Promise<
  { ok: true; password: string } | { ok: false; reason: "forbidden" | "not_found" | "failed" }
> {
  const isAdmin = await db.rpc("is_platform_admin");
  if (isAdmin.error) {
    console.error(isAdmin.error);
    return { ok: false, reason: "failed" };
  }
  if (isAdmin.data !== true) return { ok: false, reason: "forbidden" };
  let target: string | null;
  try {
    target = await findAccountByMobile(service, admin, mobile);
  } catch {
    return { ok: false, reason: "failed" };
  }
  if (!target) return { ok: false, reason: "not_found" };
  const password = temporaryPassword();
  const { error } = await admin.updateUserById(target, { password });
  if (error) {
    console.error("[account] temporary password failed", error.message);
    return { ok: false, reason: "failed" };
  }
  const audit = await service.from("admin_audit_log").insert({
    actor_user_id: actorId,
    action: "temporary_password",
    detail: `mobile ${mobile.slice(0, 4)}***${mobile.slice(-2)} user ${target}`,
  });
  if (audit.error) console.error(audit.error);
  return { ok: true, password };
}
