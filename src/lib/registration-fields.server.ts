/**
 * Server side of the central admin's registration field management (migration 0012).
 * Runs with the signed-in user's own Supabase client: the database functions check that the caller is
 * a platform admin (is_platform_admin()), validate everything again and audit every change. Nothing
 * here uses the service role, and salon owners or members have no path to these functions.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import {
  FIELD_KINDS,
  FIELD_SETTINGS,
  FIELD_STAGES,
  type FieldChanges,
} from "./registration-fields";
import { SALON_STATUSES } from "./registration-rules";

/* 0012's functions are not in the generated types.ts yet; rows are checked with zod instead. */
const loose = (db: SupabaseClient<Database>) => db as unknown as SupabaseClient;

export type FieldResult =
  | { ok: true }
  | { ok: false; reason: "forbidden" | "invalid" | "taken" | "locked" | "limit" | "failed" };
type PgError = { code?: string; message: string; hint?: string | null } | null;

/** Maps a database refusal to a reason the screen can explain in Persian. */
export function fieldRefusal(error: NonNullable<PgError>): Exclude<FieldResult, { ok: true }> {
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" && error.hint === "limit") return { ok: false, reason: "limit" };
  if (error.code === "23514" && error.hint === "locked") return { ok: false, reason: "locked" };
  if (["22023", "23514", "22P02", "P0002", "23503"].includes(error.code ?? ""))
    return { ok: false, reason: "invalid" };
  if (error.code === "23505") return { ok: false, reason: "taken" };
  console.error(error);
  return { ok: false, reason: "failed" };
}
const done = (error: PgError): FieldResult => (error ? fieldRefusal(error) : { ok: true });

const adminFieldRow = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(FIELD_KINDS),
  source: z.enum(["salon", "owner", "value"]),
  stage: z.enum(FIELD_STAGES),
  required_to_submit: z.boolean(),
  required_to_activate: z.boolean(),
  needs_admin_review: z.boolean(),
  is_private: z.boolean(),
  sort: z.number(),
  is_active: z.boolean(),
  updated_at: z.string(),
  value_count: z.number(),
  missing_by_status: z.partialRecord(z.enum(SALON_STATUSES), z.number()),
  locked: z.array(z.enum(FIELD_SETTINGS)),
});
export type AdminField = z.infer<typeof adminFieldRow>;

/**
 * Every field with its usage, for the admin screen. null: the caller is not a platform admin;
 * ready false: migration 0012 is not applied to this database yet.
 */
export async function loadAdminFields(
  base: SupabaseClient<Database>,
): Promise<{ ready: false } | { ready: true; fields: AdminField[] } | null> {
  const { data, error } = await loose(base).rpc("admin_registration_fields");
  if (error && ["42883", "PGRST202"].includes(error.code ?? "")) return { ready: false };
  if (error?.code === "42501") return null;
  if (error) {
    console.error(error);
    throw new Error("Could not load the registration fields");
  }
  return { ready: true, fields: z.array(adminFieldRow).parse(data ?? []) };
}

export async function createField(
  base: SupabaseClient<Database>,
  input: {
    key: string;
    label: string;
    kind: AdminField["kind"];
    stage: AdminField["stage"];
    requiredToSubmit: boolean;
    requiredToActivate: boolean;
    needsAdminReview: boolean;
    isPrivate: boolean;
    reason: string;
  },
): Promise<FieldResult> {
  const { error } = await loose(base).rpc("admin_create_registration_field", {
    _key: input.key,
    _label: input.label,
    _kind: input.kind,
    _stage: input.stage,
    _required_to_submit: input.requiredToSubmit,
    _required_to_activate: input.requiredToActivate,
    _needs_admin_review: input.needsAdminReview,
    _is_private: input.isPrivate,
    _reason: input.reason,
  });
  return done(error);
}

export async function updateField(
  base: SupabaseClient<Database>,
  input: { key: string; changes: FieldChanges; reason: string },
): Promise<FieldResult> {
  const { error } = await loose(base).rpc("admin_update_registration_field", {
    _key: input.key,
    _changes: input.changes,
    _reason: input.reason,
  });
  return done(error);
}

export async function reorderFields(
  base: SupabaseClient<Database>,
  input: { keys: string[]; reason: string },
): Promise<FieldResult> {
  const { error } = await loose(base).rpc("admin_reorder_registration_fields", {
    _keys: input.keys,
    _reason: input.reason,
  });
  return done(error);
}
