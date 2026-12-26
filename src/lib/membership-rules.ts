/**
 * Membership rules for the salon's people screen (migration 0011). The database decides; these
 * mirror its rules so the screen only offers what will be accepted, and give the Persian wording.
 */
import { z } from "zod";
import { cleanMobile, type MemberRole } from "./registration-rules";

export const MEMBER_STATUSES = ["invited", "active", "declined", "removed", "cancelled"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const STATUS_LABEL: Record<MemberStatus, string> = {
  invited: "در انتظار پذیرش",
  active: "فعال",
  declined: "رد کرد",
  removed: "عضویت پایان یافت",
  cancelled: "دعوت لغو شد",
};

export const MEMBER_ACTIONS = [
  "added",
  "invited",
  "reinvited",
  "invitation_cancelled",
  "accepted",
  "declined",
  "role_changed",
  "permissions_changed",
  "removed",
  "left",
  "status_changed",
  "deleted",
] as const;
export type MemberAction = (typeof MEMBER_ACTIONS)[number];

export const ACTION_LABEL: Record<MemberAction, string> = {
  added: "عضو شد",
  invited: "دعوت شد",
  reinvited: "دوباره دعوت شد",
  invitation_cancelled: "دعوت لغو شد",
  accepted: "دعوت را پذیرفت",
  declined: "دعوت را رد کرد",
  role_changed: "نقش تغییر کرد",
  permissions_changed: "دسترسی‌ها تغییر کرد",
  removed: "دسترسی قطع و عضویت لغو شد",
  left: "از سالن خارج شد",
  status_changed: "وضعیت تغییر کرد",
  deleted: "حساب حذف شد",
};

/** Roles that can be invited from the people screen (specialists are invited from the staff page). */
export const INVITABLE_HERE = ["manager", "receptionist"] as const;
/** Roles the owner can move an active member between (a specialist login keeps its role). */
export const ASSIGNABLE_ROLES = ["owner", "manager", "receptionist"] as const;

/** May someone with role `me` invite, cancel, remove or set permissions for a `target` member? */
export function canManageRole(
  me: MemberRole | null,
  isAdmin: boolean,
  target: MemberRole,
): boolean {
  if (isAdmin || me === "owner") return true;
  return me === "manager" && (target === "specialist" || target === "receptionist");
}

/** Only the owner (or a platform admin) changes roles, and never a specialist login's role. */
export function canChangeRole(
  me: MemberRole | null,
  isAdmin: boolean,
  target: MemberRole,
): boolean {
  return (isAdmin || me === "owner") && target !== "specialist";
}

export type MemberRow = {
  id: string;
  role: MemberRole;
  status: MemberStatus;
  email: string;
  fullName: string;
  specialistName: string | null;
  isMe: boolean;
};

/** Would removing or demoting this member leave the salon without an active owner? */
export function isLastOwner(members: MemberRow[], memberId: string): boolean {
  const owners = members.filter((m) => m.role === "owner" && m.status === "active");
  return owners.length === 1 && owners[0]!.id === memberId;
}

export const memberRow = z.object({
  id: z.string(),
  role: z.enum(["owner", "manager", "receptionist", "specialist"]),
  status: z.enum(MEMBER_STATUSES),
  email: z.string().nullable(),
  full_name: z.string().nullable(),
  specialist_name: z.string().nullable(),
  is_me: z.boolean().nullable(),
});

export const historyRow = z.object({
  id: z.string(),
  action: z.enum(MEMBER_ACTIONS),
  created_at: z.string(),
  actor: z.string().nullable(),
  target: z.string().nullable(),
  old_role: z.string().nullable(),
  new_role: z.string().nullable(),
  note: z.string().nullable(),
});

export type MemberChange =
  | { kind: "invite"; email: string; role: (typeof INVITABLE_HERE)[number] }
  | { kind: "invitePhone"; phone: string; role: (typeof INVITABLE_HERE)[number] }
  | { kind: "cancel"; memberId: string }
  | { kind: "setRole"; memberId: string; role: (typeof ASSIGNABLE_ROLES)[number] }
  | { kind: "remove"; memberId: string; note: string };

export const memberChange = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("invite"),
    email: z.string().trim().toLowerCase().email().max(120),
    role: z.enum(INVITABLE_HERE),
  }),
  z.object({
    kind: z.literal("invitePhone"),
    phone: z
      .string()
      .max(20)
      .transform((raw, ctx) => {
        const clean = cleanMobile(raw);
        if (clean === null) {
          ctx.addIssue({ code: "custom", message: "Not a mobile number" });
          return z.NEVER;
        }
        return clean;
      }),
    role: z.enum(INVITABLE_HERE),
  }),
  z.object({ kind: z.literal("cancel"), memberId: z.guid() }),
  z.object({ kind: z.literal("setRole"), memberId: z.guid(), role: z.enum(ASSIGNABLE_ROLES) }),
  z.object({ kind: z.literal("remove"), memberId: z.guid(), note: z.string().max(300) }),
]);

export type MemberResult =
  | { ok: true }
  | {
      ok: false;
      reason: "forbidden" | "invalid" | "taken" | "last_owner" | "failed" | "no_account";
    };

/** Persian message for a refused change. */
export const RESULT_TEXT: Record<Exclude<MemberResult, { ok: true }>["reason"], string> = {
  forbidden: "اجازه این کار را ندارید.",
  invalid: "این تغییر ممکن نیست. اطلاعات را بررسی کنید.",
  taken: "این شخص یا این متخصص قبلاً دعوت شده یا عضو سالن است.",
  last_owner: "سالن باید دست‌کم یک مالک فعال داشته باشد. ابتدا عضو دیگری را مالک کنید.",
  failed: "انجام نشد. دوباره تلاش کنید.",
  no_account:
    "با این شماره هنوز حسابی ساخته نشده است. از او بخواهید با همین شماره در SalonOS ثبت‌نام کند، بعد دوباره دعوت کنید.",
};

/** Maps a database error from the 0011 functions to a result. */
export function memberRefusal(error: { code?: string; message: string }): MemberResult {
  if (/last (owner|manager)/i.test(error.message)) return { ok: false, reason: "last_owner" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23505") return { ok: false, reason: "taken" };
  if (["22023", "23514", "22P02", "P0002", "23503"].includes(error.code ?? ""))
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "failed" };
}
