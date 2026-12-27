/**
 * Server side of the salon's people screen (migration 0011). Runs with the signed-in user's own
 * Supabase client: the database functions check every change and record it in salon_member_events.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import {
  historyRow,
  memberRefusal,
  memberRow,
  type MemberChange,
  type MemberResult,
  type MemberRow,
} from "./membership-rules";
import type { MemberRole } from "./registration-rules";

// Membership functions (migration 0013) are typed by types.ts; rows are also checked with zod.
type Db = SupabaseClient<Database>;

function fail(error: { message: string }): never {
  console.error(error);
  throw new Error("Could not load salon members");
}

async function salonOf(db: Db, slug: string) {
  const { data, error } = await db
    .from("salons")
    .select("id, name, slug")
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail(error);
  return data as { id: string; name: string; slug: string } | null;
}

/** Members, pending invitations and history of a salon; null unless the caller manages it. */
export async function loadMembers(base: SupabaseClient<Database>, slug: string) {
  const db = base;
  const salon = await salonOf(db, slug);
  if (!salon) return null;
  const [role, admin] = await Promise.all([
    db.rpc("my_salon_role", { _salon: salon.id }),
    db.rpc("is_platform_admin"),
  ]);
  if (role.error) fail(role.error);
  if (admin.error) fail(admin.error);
  const myRole = (role.data as MemberRole | null) ?? null;
  const isAdmin = admin.data === true;
  if (!isAdmin && myRole !== "owner" && myRole !== "manager") return null;
  const [list, history] = await Promise.all([
    db.rpc("salon_member_list", { _salon: salon.id }),
    db.rpc("salon_member_history", { _salon: salon.id, _limit: 50 }),
  ]);
  if (list.error) fail(list.error);
  if (history.error) fail(history.error);
  const members: MemberRow[] = z
    .array(memberRow)
    .parse(list.data ?? [])
    .map((m) => ({
      id: m.id,
      role: m.role,
      status: m.status,
      phone: m.email ?? "", // the 0013 column name; carries the mobile since 0019
      fullName: m.full_name ?? "",
      specialistName: m.specialist_name,
      isMe: m.is_me === true,
    }));
  return {
    salon: { name: salon.name, slug: salon.slug },
    myRole,
    isAdmin,
    members,
    history: z
      .array(historyRow)
      .parse(history.data ?? [])
      .map((h) => ({
        id: h.id,
        action: h.action,
        at: h.created_at,
        actor: h.actor ?? "",
        target: h.target ?? "",
        oldRole: h.old_role,
        newRole: h.new_role,
        note: h.note ?? "",
      })),
  };
}

/** One change from the people screen, through the matching 0011 function. */
export async function saveMemberChange(
  base: SupabaseClient<Database>,
  slug: string,
  change: MemberChange,
): Promise<MemberResult> {
  const db = base;
  const salon = await salonOf(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  // The member must belong to this salon: the functions check the caller's rights in the member's
  // own salon, and this keeps a request for one salon's page from touching another salon's row.
  if (change.kind === "invitePhone") {
    // By mobile, also before the person has an account (0019): invite_member_phone checks the
    // caller's rights, links a verified account at once, records the invitation.
    const { error } = await db.rpc("invite_member_phone", {
      _salon: salon.id,
      _phone: change.phone,
      _role: change.role,
    });
    return error ? memberRefusal(error) : { ok: true };
  }
  {
    const { data, error } = await db
      .from("salon_members")
      .select("id")
      .eq("id", change.memberId)
      .eq("salon_id", salon.id)
      .maybeSingle();
    if (error) return memberRefusal(error);
    if (!data) return { ok: false, reason: "forbidden" };
  }
  const call = () => {
    switch (change.kind) {
      case "cancel":
        return db.rpc("cancel_invitation", { _member: change.memberId });
      case "setRole":
        return db.rpc("set_member_role", { _member: change.memberId, _role: change.role });
      case "remove":
        return db.rpc("remove_member", { _member: change.memberId, _note: change.note });
    }
  };
  const { error } = await call();
  return error ? memberRefusal(error) : { ok: true };
}
