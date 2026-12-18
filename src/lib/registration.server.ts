/**
 * Server side of registration, membership and salon review (migration 0007).
 * Every call runs with the signed-in user's own Supabase client, so row-level security and the
 * database functions decide what is allowed; nothing here uses the service role.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { normalizePhone } from "./format";
import { cleanFieldValue, valueProblem } from "./registration-fields";
import {
  asStatus,
  isFileKind,
  type FieldRule,
  type MemberRole,
  type Profile,
  type ReviewAction,
  type ReviewState,
  type SalonStatus,
} from "./registration-rules";

/*
 * 0007's tables are not in the generated types.ts yet (it is regenerated after the migration is
 * applied). Until then this module talks to an untyped client and checks every row with zod instead.
 */
type Db = SupabaseClient;
const loose = (db: SupabaseClient<Database>) => db as unknown as Db;

export type Result =
  { ok: true } | { ok: false; reason: "forbidden" | "invalid" | "taken" | "failed" };
type PgError = { code?: string; message: string } | null;

function refused(error: NonNullable<PgError>): Result {
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (["22023", "23514", "22P02", "P0002", "23503"].includes(error.code ?? ""))
    return { ok: false, reason: "invalid" };
  if (error.code === "23505") return { ok: false, reason: "taken" };
  console.error(error);
  return { ok: false, reason: "failed" };
}
const done = (error: PgError): Result => (error ? refused(error) : { ok: true });
function fail(error: NonNullable<PgError>): never {
  console.error(error);
  throw new Error("Could not load account data");
}
/** The function or table does not exist: migration 0007 is not applied to this database yet. */
const missingSchema = (error: PgError) =>
  !!error && ["42883", "42P01", "PGRST202", "PGRST205"].includes(error.code ?? "");

// ---------------------------------------------------------------------------------------------
// Account: profile, invitations, admin flag
// ---------------------------------------------------------------------------------------------

const profileRow = z.object({
  full_name: z.string(),
  phone: z.string().nullable(),
  phone_verified_at: z.string().nullable(),
});
const invitationRow = z.object({
  id: z.string(),
  role: z.string(),
  email: z.string().nullable(),
  user_id: z.string().nullable(),
  status: z.string(),
  salons: z.object({ name: z.string(), city: z.string() }).nullable(),
});

export type Invitation = { id: string; role: MemberRole; salonName: string; city: string };
export type Account = {
  ready: boolean; // false while migration 0007 is not applied
  profile: Profile | null;
  invitations: Invitation[];
  isAdmin: boolean;
  requireVerifiedPhone: boolean;
};

export async function loadAccount(
  base: SupabaseClient<Database>,
  me: { id: string; email: string },
): Promise<Account> {
  const db = loose(base);
  const claimed = await db.rpc("claim_my_memberships");
  if (missingSchema(claimed.error))
    return {
      ready: false,
      profile: null,
      invitations: [],
      isAdmin: false,
      requireVerifiedPhone: false,
    };
  if (claimed.error) fail(claimed.error);
  const [profile, invites, admin, setting] = await Promise.all([
    db
      .from("profiles")
      .select("full_name, phone, phone_verified_at")
      .eq("user_id", me.id)
      .maybeSingle(),
    db
      .from("salon_members")
      .select("id, role, email, user_id, status, salons(name, city)")
      .eq("status", "invited"),
    db.rpc("is_platform_admin"),
    db
      .from("platform_settings")
      .select("value")
      .eq("key", "booking_requires_verified_phone")
      .maybeSingle(),
  ]);
  for (const r of [profile, invites, admin, setting]) if (r.error) fail(r.error);
  const p = profile.data ? profileRow.parse(profile.data) : null;
  const email = me.email.toLowerCase();
  return {
    ready: true,
    profile: p && {
      fullName: p.full_name,
      phone: p.phone,
      phoneVerified: p.phone_verified_at !== null,
    },
    // A manager also sees the invitations they sent; keep only the ones addressed to me.
    invitations: z
      .array(invitationRow)
      .parse(invites.data ?? [])
      .filter((r) => (r.user_id ? r.user_id === me.id : r.email === email))
      .map((r) => ({
        id: r.id,
        role: r.role as MemberRole,
        salonName: r.salons?.name ?? "",
        city: r.salons?.city ?? "",
      })),
    isAdmin: admin.data === true,
    requireVerifiedPhone: setting.data?.value === true,
  };
}

/** Creates or updates the caller's own profile (name and mobile; never the verification). */
export async function saveProfile(
  base: SupabaseClient<Database>,
  userId: string,
  input: { fullName: string; phone: string },
): Promise<Result> {
  const db = loose(base);
  const existing = await db.from("profiles").select("user_id").eq("user_id", userId).maybeSingle();
  if (existing.error) return refused(existing.error);
  const values = { full_name: input.fullName, phone: input.phone };
  const { error } = existing.data
    ? await db.from("profiles").update(values).eq("user_id", userId)
    : await db.from("profiles").insert({ user_id: userId, ...values });
  return done(error);
}

export async function respondToInvitation(
  base: SupabaseClient<Database>,
  memberId: string,
  accept: boolean,
): Promise<Result> {
  const { error } = await loose(base).rpc("respond_to_invitation", {
    _member: memberId,
    _accept: accept,
  });
  return done(error);
}

// ---------------------------------------------------------------------------------------------
// Owner: register a salon, complete it, submit it
// ---------------------------------------------------------------------------------------------

export async function registerSalon(
  base: SupabaseClient<Database>,
  input: { name: string; city: string; ownerName: string; ownerMobile: string },
): Promise<{ ok: true; slug: string } | Exclude<Result, { ok: true }>> {
  const { data, error } = await loose(base).rpc("register_salon", {
    _name: input.name,
    _city: input.city,
    _owner_name: input.ownerName,
    _owner_mobile: input.ownerMobile,
  });
  if (error) return refused(error) as Exclude<Result, { ok: true }>;
  const row = z.array(z.object({ salon_id: z.string(), slug: z.string() })).parse(data)[0];
  return row ? { ok: true, slug: row.slug } : { ok: false, reason: "failed" };
}

const fieldRow = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(["text", "long_text", "phone", "email", "file", "image", "images", "hours"]),
  source: z.enum(["salon", "owner", "value"]),
  stage: z.enum(["signup", "profile", "documents"]),
  required_to_submit: z.boolean(),
  required_to_activate: z.boolean(),
  needs_admin_review: z.boolean(),
  is_private: z.boolean(),
});
const toRule = (r: z.infer<typeof fieldRow>): FieldRule => ({
  key: r.key,
  label: r.label,
  kind: r.kind,
  source: r.source,
  stage: r.stage,
  requiredToSubmit: r.required_to_submit,
  requiredToActivate: r.required_to_activate,
  needsAdminReview: r.needs_admin_review,
  isPrivate: r.is_private,
});
const valueRow = z.object({
  field_key: z.string(),
  value: z.string(),
  file_paths: z.array(z.string()),
  review_state: z.enum(["pending", "accepted", "rejected"]),
});
const historyRow = z.object({
  from_status: z.string().nullable(),
  to_status: z.string(),
  note: z.string(),
  actor_kind: z.string(),
  created_at: z.string(),
});
const salonRow = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  city: z.string(),
  address: z.string(),
  phone: z.string(),
  email: z.string(),
  description: z.string(),
  tagline: z.string(),
  status: z.string(),
  review_note: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  submitted_at: z.string().nullable(),
});
const SALON_COLUMNS_SQL =
  "id, name, slug, city, address, phone, email, description, tagline, status, review_note, created_at, updated_at, submitted_at";

export type RegistrationValue = {
  value: string;
  files: string[];
  review: "pending" | "accepted" | "rejected";
};
const valuesByKey = (rows: unknown) =>
  Object.fromEntries(
    z
      .array(valueRow)
      .parse(rows ?? [])
      .map((v) => [v.field_key, { value: v.value, files: v.file_paths, review: v.review_state }]),
  ) as Record<string, RegistrationValue>;
const mapHistory = (rows: unknown) =>
  z
    .array(historyRow)
    .parse(rows ?? [])
    .map((h) => ({
      from: h.from_status ? asStatus(h.from_status) : null,
      to: asStatus(h.to_status),
      note: h.note,
      by: h.actor_kind,
      at: h.created_at,
    }));

/**
 * Review decisions per field (0008: one table for every source). Falls back to the 0007 column on
 * extra values when 0008 is not applied yet.
 */
async function loadReviews(db: Db, salonId: string, values: Record<string, RegistrationValue>) {
  const { data, error } = await db
    .from("salon_field_reviews")
    .select("field_key, state")
    .eq("salon_id", salonId);
  if (missingSchema(error))
    return Object.fromEntries(
      Object.entries(values).flatMap(([k, v]) => (v.review === "pending" ? [] : [[k, v.review]])),
    ) as Record<string, ReviewState>;
  if (error) fail(error);
  return Object.fromEntries(
    z
      .array(z.object({ field_key: z.string(), state: z.enum(["accepted", "rejected"]) }))
      .parse(data ?? [])
      .map((r) => [r.field_key, r.state]),
  ) as Record<string, ReviewState>;
}

async function salonIdOf(db: Db, slug: string): Promise<string | null> {
  const { data, error } = await db.from("salons").select("id").eq("slug", slug).maybeSingle();
  if (error) fail(error);
  return (data as { id: string } | null)?.id ?? null;
}

/** The owner's view of their registration; null unless the caller manages the salon. */
export async function loadOnboarding(base: SupabaseClient<Database>, slug: string) {
  const db = loose(base);
  const salon = await db.from("salons").select(SALON_COLUMNS_SQL).eq("slug", slug).maybeSingle();
  if (salon.error) fail(salon.error);
  if (!salon.data) return null;
  const s = salonRow.parse(salon.data);
  const manager = await db.rpc("is_salon_manager", { _salon: s.id });
  if (manager.error) fail(manager.error);
  if (manager.data !== true) return null;
  const [fields, values, missing, history] = await Promise.all([
    db.from("salon_registration_fields").select("*").eq("is_active", true).order("sort"),
    db.from("salon_registration_values").select("*").eq("salon_id", s.id),
    db.rpc("salon_missing_fields", { _salon: s.id, _purpose: "submit" }),
    db.from("salon_status_history").select("*").eq("salon_id", s.id).order("created_at"),
  ]);
  for (const r of [fields, values, missing, history]) if (r.error) fail(r.error);
  const vals = valuesByKey(values.data);
  return {
    salon: { ...s, status: asStatus(s.status) as SalonStatus },
    fields: z.array(fieldRow).parse(fields.data).map(toRule),
    values: vals,
    reviews: await loadReviews(db, s.id, vals),
    missing: z.array(z.string()).parse(missing.data ?? []),
    history: mapHistory(history.data),
  };
}

export async function saveOnboarding(
  base: SupabaseClient<Database>,
  slug: string,
  input: {
    fields: Record<string, string>;
    values: Record<string, { value: string; files: string[] }>;
  },
): Promise<Result> {
  const db = loose(base);
  const salonId = await salonIdOf(db, slug);
  if (!salonId) return { ok: false, reason: "forbidden" };
  if (Object.values(input.values).some((v) => v.files.some((f) => !f.startsWith(`${salonId}/`))))
    return { ok: false, reason: "invalid" };
  // 0012: each extra value is cleaned and checked by its field kind, as the database does again.
  let values = input.values;
  if (Object.keys(values).length > 0) {
    const kinds = await db
      .from("salon_registration_fields")
      .select("key, kind")
      .eq("source", "value")
      .eq("is_active", true);
    if (kinds.error) fail(kinds.error);
    const kindOf = new Map(
      z
        .array(z.object({ key: z.string(), kind: fieldRow.shape.kind }))
        .parse(kinds.data ?? [])
        .map((f) => [f.key, f.kind]),
    );
    const cleaned: typeof values = {};
    for (const [key, v] of Object.entries(values)) {
      const kind = kindOf.get(key);
      if (!kind) return { ok: false, reason: "invalid" };
      const value = cleanFieldValue(kind, v.value);
      if (valueProblem(kind, value, v.files) !== null) return { ok: false, reason: "invalid" };
      cleaned[key] = { value, files: v.files };
    }
    values = cleaned;
  }
  // The salon phone is stored the same way as phone values (Latin digits, no separators).
  const fields =
    typeof input.fields["phone"] === "string" && input.fields["phone"].trim() !== ""
      ? { ...input.fields, phone: normalizePhone(input.fields["phone"]) }
      : input.fields;
  const { error } = await db.rpc("save_salon_registration", {
    _salon: salonId,
    _fields: fields,
    _values: values,
  });
  return done(error);
}

export async function submitOnboarding(
  base: SupabaseClient<Database>,
  slug: string,
): Promise<{ ok: true; missing: string[] } | Exclude<Result, { ok: true }>> {
  const db = loose(base);
  const salonId = await salonIdOf(db, slug);
  if (!salonId) return { ok: false, reason: "forbidden" };
  const { data, error } = await db.rpc("submit_salon_for_review", { _salon: salonId });
  if (error) return refused(error) as Exclude<Result, { ok: true }>;
  return { ok: true, missing: z.array(z.string()).parse(data ?? []) };
}

/** Owner invites a manager; owner or manager invites a specialist (must belong to the salon). */
export async function inviteMember(
  base: SupabaseClient<Database>,
  input: {
    slug: string;
    email: string;
    role: "manager" | "specialist";
    specialistId: string | null;
  },
): Promise<Result> {
  const db = loose(base);
  const salonId = await salonIdOf(db, input.slug);
  if (!salonId) return { ok: false, reason: "forbidden" };
  if (input.role === "specialist" && !input.specialistId) return { ok: false, reason: "invalid" };
  const { error } = await db.rpc("invite_member", {
    _salon: salonId,
    _email: input.email,
    _role: input.role,
    _specialist: input.specialistId,
  });
  return done(error);
}

// ---------------------------------------------------------------------------------------------
// Platform admin: overview, one salon, decisions
// ---------------------------------------------------------------------------------------------

async function isAdmin(db: Db) {
  const { data, error } = await db.rpc("is_platform_admin");
  if (missingSchema(error)) return false;
  if (error) fail(error);
  return data === true;
}

/** Counts by status and the filtered list; null unless the caller is a platform admin. */
export async function adminOverview(
  base: SupabaseClient<Database>,
  input: { status: SalonStatus | null; search: string },
) {
  const db = loose(base);
  if (!(await isAdmin(db))) return null;
  let list = db
    .from("salons")
    .select("id, name, slug, city, status, created_at, updated_at, submitted_at")
    .order("updated_at", { ascending: false })
    .limit(200);
  if (input.status) list = list.eq("status", input.status);
  const q = input.search.trim().replace(/[%,()*]/g, "");
  if (q) list = list.or(`name.ilike.%${q}%,city.ilike.%${q}%,slug.ilike.%${q}%`);
  const [counts, salons] = await Promise.all([db.rpc("admin_salon_counts"), list]);
  if (counts.error) fail(counts.error);
  if (salons.error) fail(salons.error);
  const byStatus = Object.fromEntries(
    z
      .array(z.object({ status: z.string(), n: z.coerce.number() }))
      .parse(counts.data ?? [])
      .map((c) => [c.status, c.n]),
  ) as Partial<Record<SalonStatus, number>>;
  return {
    counts: byStatus,
    salons: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          slug: z.string(),
          city: z.string(),
          status: z.string(),
          created_at: z.string(),
          updated_at: z.string(),
          submitted_at: z.string().nullable(),
        }),
      )
      .parse(salons.data ?? [])
      .map((s) => ({ ...s, status: asStatus(s.status) })),
  };
}

const memberRow = z.object({
  id: z.string(),
  role: z.string(),
  status: z.string(),
  email: z.string().nullable(),
  user_id: z.string().nullable(),
  created_at: z.string(),
});

/** Everything about one salon for review, with short-lived links to its private files. */
export async function adminSalon(base: SupabaseClient<Database>, salonId: string) {
  const db = loose(base);
  if (!(await isAdmin(db))) return null;
  const salon = await db.from("salons").select(SALON_COLUMNS_SQL).eq("id", salonId).maybeSingle();
  if (salon.error) fail(salon.error);
  if (!salon.data) return null;
  const [fields, values, history, audit, members, missing] = await Promise.all([
    db.from("salon_registration_fields").select("*").eq("is_active", true).order("sort"),
    db.from("salon_registration_values").select("*").eq("salon_id", salonId),
    db.from("salon_status_history").select("*").eq("salon_id", salonId).order("created_at"),
    db
      .from("admin_audit_log")
      .select("action, detail, created_at")
      .eq("salon_id", salonId)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("salon_members")
      .select("id, role, status, email, user_id, created_at")
      .eq("salon_id", salonId),
    db.rpc("salon_missing_fields", { _salon: salonId, _purpose: "activate" }),
  ]);
  for (const r of [fields, values, history, audit, members, missing]) if (r.error) fail(r.error);
  const people = z.array(memberRow).parse(members.data ?? []);
  const ids = people.flatMap((m) => (m.user_id ? [m.user_id] : []));
  const profiles = ids.length
    ? await db
        .from("profiles")
        .select("user_id, full_name, phone, phone_verified_at")
        .in("user_id", ids)
    : { data: [], error: null };
  if (profiles.error) fail(profiles.error);
  const profileOf = new Map(
    z
      .array(profileRow.extend({ user_id: z.string() }))
      .parse(profiles.data ?? [])
      .map((p) => [p.user_id, p]),
  );
  const rules = z.array(fieldRow).parse(fields.data).map(toRule);
  const vals = valuesByKey(values.data);
  const fileKeys = rules.filter((r) => isFileKind(r.kind)).map((r) => r.key);
  const paths = fileKeys.flatMap((k) => vals[k]?.files ?? []);
  const links: Record<string, string> = {};
  if (paths.length) {
    const signed = await db.storage.from("salon-private").createSignedUrls(paths, 600);
    if (signed.error) console.error(signed.error);
    for (const s of signed.data ?? []) if (s.path && s.signedUrl) links[s.path] = s.signedUrl;
  }
  const owner = people.find((m) => m.role === "owner" && m.status === "active");
  const ownerProfile = owner?.user_id ? profileOf.get(owner.user_id) : undefined;
  return {
    salon: { ...salonRow.parse(salon.data), status: asStatus(salonRow.parse(salon.data).status) },
    fields: rules,
    values: vals,
    reviews: await loadReviews(db, salonId, vals),
    owner: {
      owner_name: ownerProfile?.full_name ?? "",
      owner_mobile: ownerProfile?.phone ?? "",
      mobileVerified: !!ownerProfile?.phone_verified_at,
    },
    fileLinks: links,
    missingToApprove: z.array(z.string()).parse(missing.data ?? []),
    history: mapHistory(history.data),
    audit: z
      .array(z.object({ action: z.string(), detail: z.unknown(), created_at: z.string() }))
      .parse(audit.data ?? [])
      .map((a) => ({ action: a.action, at: a.created_at, detail: JSON.stringify(a.detail) })),
    members: people.map((m) => {
      const p = m.user_id ? profileOf.get(m.user_id) : undefined;
      return {
        id: m.id,
        role: m.role as MemberRole,
        status: m.status,
        email: m.email,
        name: p?.full_name ?? "",
        phone: p?.phone ?? null,
        phoneVerified: !!p?.phone_verified_at,
        since: m.created_at,
      };
    }),
  };
}

export async function adminReview(
  base: SupabaseClient<Database>,
  input: { salonId: string; action: ReviewAction; note: string },
): Promise<Result> {
  const { error } = await loose(base).rpc("review_salon", {
    _salon: input.salonId,
    _action: input.action,
    _note: input.note,
  });
  return done(error);
}

export async function adminEdit(
  base: SupabaseClient<Database>,
  input: {
    salonId: string;
    fields: Record<string, string>;
    reviews: Record<string, "pending" | "accepted" | "rejected">;
    reason: string;
  },
): Promise<Result> {
  const { error } = await loose(base).rpc("admin_update_salon", {
    _salon: input.salonId,
    _fields: input.fields,
    _reviews: input.reviews,
    _reason: input.reason,
  });
  return done(error);
}

// ---------------------------------------------------------------------------------------------
// Customer: own bookings
// ---------------------------------------------------------------------------------------------

const myBookingRow = z.object({
  id: z.string(),
  code: z.string(),
  day: z.string(),
  status: z.string(),
  total: z.number(),
  start_min: z.number().nullable(),
  end_min: z.number().nullable(),
  is_past: z.boolean(),
  can_cancel: z.boolean(),
  cancel_until_min: z.number(),
  salon_name: z.string(),
  salon_slug: z.string(),
  salon_city: z.string(),
  salon_address: z.string(),
  salon_phone: z.string(),
  items: z.array(
    z.object({
      service: z.string(),
      specialist: z.string(),
      start: z.number(),
      end: z.number().nullable(),
      price: z.number(),
    }),
  ),
});
export type MyBooking = {
  id: string;
  code: string;
  day: string;
  status: string;
  total: number;
  start: number | null;
  end: number | null;
  isPast: boolean;
  canCancel: boolean;
  cancelUntilMin: number;
  salon: { name: string; slug: string; city: string; address: string; phone: string };
  items: {
    service: string;
    specialist: string;
    start: number;
    end: number | null;
    price: number;
  }[];
};

/**
 * The signed-in customer's own bookings (my_bookings, migration 0009: filtered by auth.uid() in the
 * database). Empty until that migration is applied.
 */
export async function loadMyBookings(base: SupabaseClient<Database>): Promise<MyBooking[]> {
  const { data, error } = await loose(base).rpc("my_bookings");
  if (missingSchema(error)) return [];
  if (error) fail(error);
  return z
    .array(myBookingRow)
    .parse(data ?? [])
    .map((b) => ({
      id: b.id,
      code: b.code,
      day: b.day,
      status: b.status,
      total: b.total,
      start: b.start_min,
      end: b.end_min,
      isPast: b.is_past,
      canCancel: b.can_cancel,
      cancelUntilMin: b.cancel_until_min,
      salon: {
        name: b.salon_name,
        slug: b.salon_slug,
        city: b.salon_city,
        address: b.salon_address,
        phone: b.salon_phone,
      },
      items: b.items,
    }));
}

export type CancelResult = "cancelled" | "too_late" | "not_cancellable" | "not_found" | "failed";

/** The customer cancels one of their own bookings; the database checks owner, status and the salon's cut-off. */
export async function cancelMyBooking(
  base: SupabaseClient<Database>,
  bookingId: string,
): Promise<CancelResult> {
  const { data, error } = await loose(base).rpc("cancel_my_booking", { p_booking: bookingId });
  if (error) {
    console.error(error);
    return "failed";
  }
  const r = z.enum(["cancelled", "too_late", "not_cancellable", "not_found"]).safeParse(data);
  return r.success ? r.data : "failed";
}
