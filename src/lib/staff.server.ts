import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { offerProblem } from "./offer-rules";
import { checkWindows, daysBetween, timeOffProblem, type Window } from "./schedule-rules";
import {
  canActOn,
  canView,
  PERMISSION_COLUMNS,
  PERMISSIONS,
  type Access,
  type Permission,
  type Permissions,
} from "./staff-rules";
type StaffDb = SupabaseClient<Database>;
import { with0018 } from "./db-0018";
import type { OfferInput, StaffChange, StaffResult, WorkspaceChange } from "./staff-changes";

/*
 * Specialist access, services, working hours and time off.
 * Every helper takes the signed-in caller's client, so row-level security (migrations 0007/0008) applies;
 * the checks here repeat it so the caller gets a clear answer instead of an empty write.
 */

const FORBIDDEN: StaffResult = { ok: false, reason: "forbidden" };
const INVALID: StaffResult = { ok: false, reason: "invalid" };

function fail(error: { message: string } | null): never {
  console.error(error);
  throw new Error("Could not load staff data");
}

function written(
  result: { data: unknown[] | null; error: { code?: string; message: string } | null },
  expected = 1,
): StaffResult {
  if (result.error) return refused(result.error);
  // The database repeats the access check; a write that touches fewer rows was refused there.
  return (result.data?.length ?? 0) >= expected ? { ok: true } : FORBIDDEN;
}

/** Maps a database error to the answer the screen shows. */
function refused(error: { code?: string; message: string }): StaffResult {
  // 23505 unique, 23P01 exclusion: the value is already in use.
  if (error.code === "23505" || error.code === "23P01") return { ok: false, reason: "taken" };
  // 42501: refused by a policy or by a transactional function's own permission check.
  if (error.code === "42501") return FORBIDDEN;
  // 22023 invalid parameter, 23514 check or same-salon trigger, 22P02 bad value (e.g. zone).
  if (error.code === "22023" || error.code === "23514" || error.code === "22P02") return INVALID;
  console.error(error);
  return { ok: false, reason: "failed" };
}

/** Result of one of the transactional schedule functions: all of it happened, or none of it. */
function done(result: { error: { code?: string; message: string } | null }): StaffResult {
  return result.error ? refused(result.error) : { ok: true };
}

const permissionsOf = (
  row: Record<(typeof PERMISSION_COLUMNS)[Permission], boolean>,
): Permissions => ({
  services: row.can_edit_services,
  define: row.can_define_services,
  schedule: row.can_edit_schedule,
  timeOff: row.can_edit_time_off,
});

/** Invited or active membership (migration 0013 keeps ended rows as history). */
const liveStatus = (status: string | undefined) =>
  status === undefined || status === "invited" || status === "active";

/** Permission switches as the 0011 membership functions take them. */
const permissionJson = (p: Permissions) => ({
  services: p.services,
  define: p.define,
  schedule: p.schedule,
  time_off: p.timeOff,
});

/** Salons where the signed-in user is an active owner, manager or specialist, with that role. */
export async function listMySalons(
  base: SupabaseClient<Database>,
  email: string,
  userId: string | null = null,
) {
  // "*": every membership column (status, user_id, specialist_id) and the salon's status (0009).
  const { data, error } = await base
    .from("salon_members")
    .select("*, salons(*)")
    .order("created_at");
  if (error) fail(error);
  type Row = {
    role: string;
    email: string | null;
    status?: string;
    specialist_id?: string | null;
    salons: { name: string; slug: string; city: string; status?: string } | null;
  };
  type MySalon = {
    name: string;
    slug: string;
    city: string;
    salonStatus: string;
    /** What the salon screens offer: management, the front desk, or one specialist's own pages. */
    role: "manager" | "receptionist" | "specialist";
    /** The membership's own role, for the workspace switcher (owner and manager both manage). */
    memberRole: "owner" | "manager" | "receptionist" | "specialist";
    specialistId: string | null;
  };
  const mine = email.toLowerCase();
  return (data as Row[]).flatMap((row): MySalon[] => {
    // A manager also reads the other members of their salon: keep the caller's own rows only, by user
    // id once a row is linked (0007), else by email.
    if (!row.salons || (row.status ?? "active") !== "active") return [];
    const linked = (row as { user_id?: string | null }).user_id ?? null;
    if (linked ? linked !== userId : row.email !== mine) return [];
    const salon = {
      name: row.salons.name,
      slug: row.salons.slug,
      city: row.salons.city,
      salonStatus: row.salons.status ?? "approved",
    };
    if (row.role === "specialist")
      return row.specialist_id
        ? [
            {
              ...salon,
              role: "specialist" as const,
              memberRole: "specialist" as const,
              specialistId: row.specialist_id,
            },
          ]
        : [];
    if (row.role === "receptionist")
      return [
        {
          ...salon,
          role: "receptionist" as const,
          memberRole: "receptionist" as const,
          specialistId: null,
        },
      ];
    if (row.role !== "owner" && row.role !== "manager") return [];
    return [{ ...salon, role: "manager" as const, memberRole: row.role, specialistId: null }];
  });
}

/** The salon behind a slug and what the caller is there, or null when the caller is not staff of it. */
async function salonAccess(db: StaffDb, slug: string, email: string) {
  const { data: salon, error } = await db
    .from("salons")
    .select("id, name, slug")
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail(error);
  if (!salon) return null;
  const { data: manager, error: roleError } = await db.rpc("is_salon_manager", {
    _salon: salon.id,
  });
  if (roleError) fail(roleError);
  if (manager) return { salon, access: { role: "manager" } as Access };
  // Not a manager, so row-level security shows only the caller's own rows (by user id after 0007,
  // by email before it). "*" so the 0007 status column is read when it exists.
  const { data: rows, error: memberError } = await db
    .from("salon_members")
    .select("*")
    .eq("salon_id", salon.id)
    .eq("role", "specialist");
  if (memberError) fail(memberError);
  const mine = email.toLowerCase();
  const member = (rows ?? []).find((r) => {
    const row = r as typeof r & { status?: string; user_id?: string | null };
    if ((row.status ?? "active") !== "active") return false;
    return "user_id" in row && row.user_id ? true : row.email === mine;
  });
  if (!member?.specialist_id) return null;
  const access: Access = {
    role: "specialist",
    specialistId: member.specialist_id,
    permissions: permissionsOf(member),
  };
  return { salon, access };
}

// ---------------------------------------------------------------------------------------------
// Manager: who may sign in as which specialist, and the salon's stations
// ---------------------------------------------------------------------------------------------

/** Specialists with their sign-in email and permissions, plus stations; null unless the caller manages the salon. */
export async function loadStaff(base: SupabaseClient<Database>, slug: string, email: string) {
  const db = base;
  const found = await salonAccess(db, slug, email);
  if (!found || found.access.role !== "manager") return null;
  const salonId = found.salon.id;
  const [specialists, members, stations, lines] = await Promise.all([
    db
      .from("specialists")
      .select("id, name, title, is_active")
      .eq("salon_id", salonId)
      .order("name"),
    db.from("salon_members").select("*").eq("salon_id", salonId).eq("role", "specialist"),
    db
      .from("stations")
      .select("id, name, line_id, is_active")
      .eq("salon_id", salonId)
      .order("sort"),
    db.from("lines").select("id, name").eq("salon_id", salonId).eq("is_active", true).order("sort"),
  ]);
  if (specialists.error) fail(specialists.error);
  if (members.error) fail(members.error);
  if (stations.error) fail(stations.error);
  if (lines.error) fail(lines.error);
  return {
    salon: { name: found.salon.name, slug: found.salon.slug },
    specialists: specialists.data.map((sp) => {
      // Only a live login counts: since 0011 a removed, declined or cancelled row stays as history.
      const member = members.data.find(
        (m) => m.specialist_id === sp.id && liveStatus((m as { status?: string }).status),
      );
      return {
        id: sp.id,
        name: sp.name,
        title: sp.title,
        active: sp.is_active,
        login: member
          ? {
              id: member.id,
              email: member.email,
              permissions: permissionsOf(member),
              pending: (member as { status?: string }).status === "invited",
            }
          : null,
      };
    }),
    stations: stations.data.map((s) => ({
      id: s.id,
      name: s.name,
      lineId: s.line_id,
      active: s.is_active,
    })),
    lines: lines.data,
  };
}

export async function saveStaffChange(
  base: SupabaseClient<Database>,
  slug: string,
  email: string,
  change: StaffChange,
  /** Finds the account that signs in with a mobile (server, service role); needed for grantPhone. */
  findAccount?: (mobile: string) => Promise<string | null>,
): Promise<StaffResult> {
  const db = base;
  const found = await salonAccess(db, slug, email);
  if (!found || found.access.role !== "manager") return FORBIDDEN;
  const salon_id = found.salon.id;
  switch (change.kind) {
    // Since 0011 every membership change goes through a database function that checks the caller
    // and records the change in salon_member_events; direct writes to salon_members are refused.
    case "grant":
      return done(
        await db.rpc("invite_member", {
          _salon: salon_id,
          _email: change.email,
          _role: "specialist",
          _specialist: change.specialistId,
          _permissions: permissionJson(change.permissions),
        }),
      );
    case "grantPhone": {
      if (!findAccount) return { ok: false, reason: "failed" };
      const userId = await findAccount(change.phone);
      if (!userId) return { ok: false, reason: "no_account" };
      return done(
        await with0018(db).rpc("invite_member_user", {
          _salon: salon_id,
          _user: userId,
          _role: "specialist",
          _specialist: change.specialistId,
          _permissions: permissionJson(change.permissions),
        }),
      );
    }
    case "permissions":
      return done(
        await db.rpc("set_member_permissions", {
          _member: change.memberId,
          _permissions: permissionJson(change.permissions),
        }),
      );
    case "revoke": {
      // A login not accepted yet is an invitation to withdraw; an accepted one is a membership to end.
      const { data, error } = await db
        .from("salon_members")
        .select("*")
        .eq("id", change.memberId)
        .eq("salon_id", salon_id)
        .eq("role", "specialist")
        .maybeSingle();
      if (error) return refused(error);
      if (!data) return FORBIDDEN;
      const status = (data as { status?: string }).status ?? "active";
      return done(
        status === "invited"
          ? await db.rpc("cancel_invitation", { _member: change.memberId })
          : await db.rpc("remove_member", { _member: change.memberId, _note: "" }),
      );
    }
    case "addStation":
      return addStation(db, salon_id, change.name, change.lineId);
    case "updateStation":
      return written(
        await db
          .from("stations")
          .update({ name: change.name, line_id: change.lineId, is_active: change.active })
          .eq("id", change.id)
          .eq("salon_id", salon_id)
          .select("id"),
      );
  }
}

async function nextSort(db: StaffDb, table: "lines" | "services" | "stations", salonId: string) {
  const { data } = await db
    .from(table)
    .select("sort")
    .eq("salon_id", salonId)
    .order("sort", { ascending: false })
    .limit(1);
  return (data?.[0]?.sort ?? 0) + 1;
}

async function addStation(db: StaffDb, salon_id: string, name: string, lineId: string | null) {
  return written(
    await db
      .from("stations")
      .insert({ salon_id, name, line_id: lineId, sort: await nextSort(db, "stations", salon_id) })
      .select("id"),
  );
}

// ---------------------------------------------------------------------------------------------
// One specialist's workspace: services, weekly hours, hours per date, time off
// ---------------------------------------------------------------------------------------------

/**
 * Everything one specialist sets up, for the Jalali month `from`..`to` (calendar) and from `today` on
 * (time-off list). Null when the caller is neither a manager of the salon nor this specialist.
 */
export async function loadWorkspace(
  base: SupabaseClient<Database>,
  input: {
    slug: string;
    email: string;
    specialistId: string;
    from: string;
    to: string;
    today: string;
  },
) {
  const db = base;
  const found = await salonAccess(db, input.slug, input.email);
  if (!found || !canView(found.access, input.specialistId)) return null;
  const salonId = found.salon.id;
  const sp = input.specialistId;
  const [specialist, lines, services, stations, offers, weekly, dated, monthOff, upcomingOff] =
    await Promise.all([
      db
        .from("specialists")
        .select("id, name, title, is_active")
        .eq("salon_id", salonId)
        .eq("id", sp)
        .maybeSingle(),
      db.from("lines").select("id, name, is_active").eq("salon_id", salonId).order("sort"),
      db
        .from("services")
        .select("id, line_id, name, zone, is_active")
        .eq("salon_id", salonId)
        .order("sort"),
      db
        .from("stations")
        .select("id, name, line_id, is_active")
        .eq("salon_id", salonId)
        .order("sort"),
      db
        .from("specialist_services")
        .select("id, service_id, duration_min, cleanup_min, price, station_id")
        .eq("salon_id", salonId)
        .eq("specialist_id", sp)
        .eq("is_active", true),
      db
        .from("work_hours")
        .select("weekday, start_min, end_min")
        .eq("salon_id", salonId)
        .eq("specialist_id", sp),
      db
        .from("work_days")
        .select("day, start_min, end_min")
        .eq("salon_id", salonId)
        .eq("specialist_id", sp)
        .gte("day", input.from)
        .lte("day", input.to),
      db
        .from("time_off")
        .select("id, day, start_min, end_min, reason")
        .eq("salon_id", salonId)
        .eq("specialist_id", sp)
        .gte("day", input.from)
        .lte("day", input.to),
      db
        .from("time_off")
        .select("id, day, start_min, end_min, reason")
        .eq("salon_id", salonId)
        .eq("specialist_id", sp)
        .gte("day", input.today)
        .order("day")
        .order("start_min")
        .limit(200),
    ]);
  for (const r of [
    specialist,
    lines,
    services,
    stations,
    offers,
    weekly,
    dated,
    monthOff,
    upcomingOff,
  ]) {
    if (r.error) fail(r.error);
  }
  if (!specialist.data) return null;
  const access = found.access;
  const toOff = (t: {
    id: string;
    day: string;
    start_min: number;
    end_min: number;
    reason: string;
  }) => ({
    id: t.id,
    day: t.day,
    start: t.start_min,
    end: t.end_min,
    reason: t.reason,
  });
  const can = Object.fromEntries(
    PERMISSIONS.map((p) => [p, canActOn(access, sp, p)]),
  ) as Permissions;
  return {
    salon: { name: found.salon.name, slug: found.salon.slug },
    role: access.role,
    can,
    specialist: {
      id: specialist.data.id,
      name: specialist.data.name,
      title: specialist.data.title,
      active: specialist.data.is_active,
    },
    lines: (lines.data ?? []).map((l) => ({ id: l.id, name: l.name, active: l.is_active })),
    services: (services.data ?? []).map((s) => ({
      id: s.id,
      lineId: s.line_id,
      name: s.name,
      zone: s.zone,
      active: s.is_active,
    })),
    stations: (stations.data ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      lineId: s.line_id,
      active: s.is_active,
    })),
    offers: (offers.data ?? []).map((o) => ({
      id: o.id,
      serviceId: o.service_id,
      duration: o.duration_min,
      cleanup: o.cleanup_min,
      price: o.price,
      stationId: o.station_id,
    })),
    weekly: (weekly.data ?? []).map((w) => ({
      weekday: w.weekday,
      start: w.start_min,
      end: w.end_min,
    })),
    dated: (dated.data ?? []).map((d) => ({ day: d.day, start: d.start_min, end: d.end_min })),
    monthOff: (monthOff.data ?? []).map(toOff),
    upcomingOff: (upcomingOff.data ?? []).map(toOff),
  };
}

const NEEDS: Record<WorkspaceChange["kind"], Permission[]> = {
  setOffer: ["services"],
  removeOffer: ["services"],
  defineService: ["define", "services"],
  addStation: ["define"],
  setWeekday: ["schedule"],
  setDays: ["schedule"],
  clearDays: ["schedule"],
  addTimeOff: ["timeOff"],
  removeTimeOff: ["timeOff"],
};

/** Saves one change to a specialist's services, hours or time off. Bookings already made are never altered. */
export async function saveWorkspaceChange(
  base: SupabaseClient<Database>,
  input: { slug: string; email: string; specialistId: string; change: WorkspaceChange },
): Promise<StaffResult> {
  const db = base;
  const found = await salonAccess(db, input.slug, input.email);
  if (!found) return FORBIDDEN;
  const { change, specialistId } = input;
  if (!NEEDS[change.kind].every((p) => canActOn(found.access, specialistId, p))) return FORBIDDEN;
  const salon_id = found.salon.id;
  const specialist_id = specialistId;

  switch (change.kind) {
    case "setOffer":
      if (offerProblem(change)) return INVALID;
      return upsertOffer(db, salon_id, specialist_id, change.serviceId, change);
    case "removeOffer":
      return written(
        await db
          .from("specialist_services")
          .update({ is_active: false })
          .eq("id", change.offerId)
          .eq("salon_id", salon_id)
          .eq("specialist_id", specialist_id)
          .select("id"),
      );
    case "defineService":
      if (offerProblem(change) || (change.lineId === null) === (change.newLine === null))
        return INVALID;
      // One transaction in the database: the new line (if any), the service and the link, or nothing.
      return done(
        await db.rpc("define_specialist_service", {
          _salon: salon_id,
          _specialist: specialist_id,
          ...(change.lineId !== null ? { _line: change.lineId } : {}),
          ...(change.newLine !== null ? { _new_line: change.newLine } : {}),
          _name: change.name,
          _zone: change.zone,
          _duration: change.duration,
          _cleanup: change.cleanup,
          _price: change.price,
          ...(change.stationId !== null ? { _station: change.stationId } : {}),
        }),
      );
    case "addStation":
      return addStation(db, salon_id, change.name, change.lineId);
    case "setWeekday": {
      const checked = checkWindows(change.windows);
      if (!checked.ok || change.weekday < 0 || change.weekday > 6) return INVALID;
      // Old and new windows are swapped in one transaction; a refused save keeps the old hours.
      return done(
        await db.rpc("replace_weekday_hours", {
          _salon: salon_id,
          _specialist: specialist_id,
          _weekday: change.weekday,
          _windows: toJson(checked.windows),
        }),
      );
    }
    case "setDays":
    case "clearDays": {
      const windows =
        change.kind === "setDays"
          ? checkWindows(change.windows)
          : { ok: true as const, windows: [] };
      if (!windows.ok || change.days.length === 0 || change.days.length > 31) return INVALID;
      if (change.kind === "setDays" && windows.windows.length === 0) return INVALID;
      // One transaction; an empty list removes the dates' own hours so they follow the weekly hours.
      return done(
        await db.rpc("set_day_hours", {
          _salon: salon_id,
          _specialist: specialist_id,
          _days: change.days,
          _windows: toJson(windows.windows),
        }),
      );
    }
    case "addTimeOff": {
      if (timeOffProblem(change)) return INVALID;
      const rows = daysBetween(change.from, change.to).map((day) => ({
        salon_id,
        specialist_id,
        day,
        start_min: change.start,
        end_min: change.end,
        reason: change.reason.trim(),
      }));
      return written(await db.from("time_off").insert(rows).select("id"), rows.length);
    }
    case "removeTimeOff":
      return written(
        await db
          .from("time_off")
          .delete()
          .eq("id", change.id)
          .eq("salon_id", salon_id)
          .eq("specialist_id", specialist_id)
          .select("id"),
      );
  }
}

const toJson = (windows: Window[]): Json => windows.map((w) => ({ start: w.start, end: w.end }));

/** Adds a service to a specialist, or changes it; a service removed earlier is switched back on. */
async function upsertOffer(
  db: StaffDb,
  salon_id: string,
  specialist_id: string,
  service_id: string,
  values: OfferInput,
): Promise<StaffResult> {
  const columns = {
    duration_min: values.duration,
    cleanup_min: values.cleanup,
    price: values.price,
    station_id: values.stationId,
  };
  const { data: existing, error } = await db
    .from("specialist_services")
    .select("id")
    .eq("salon_id", salon_id)
    .eq("specialist_id", specialist_id)
    .eq("service_id", service_id)
    .maybeSingle();
  if (error) return written({ data: null, error });
  return written(
    existing
      ? await db
          .from("specialist_services")
          .update({ ...columns, is_active: true })
          .eq("id", existing.id)
          .select("id")
      : await db
          .from("specialist_services")
          .insert({ salon_id, specialist_id, service_id, ...columns })
          .select("id"),
  );
}
