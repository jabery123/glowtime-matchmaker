import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { checkWindows, REASON_MAX, type Window } from "./schedule-rules";

/*
 * The salon's opening hours and holidays (migration 0010). Every call uses the signed-in caller's
 * client: the database functions check that the caller manages the salon, and row-level security keeps
 * other salons' rows out. Nothing here trusts the browser for the salon or the caller's role.
 */

export type SalonScheduleChange =
  | { kind: "enable"; enabled: boolean }
  | { kind: "setWeekday"; weekday: number; windows: Window[] }
  | { kind: "addClosure"; from: string; to: string; start: number; end: number; reason: string }
  | { kind: "removeClosure"; id: string };

export type SalonScheduleResult =
  { ok: true } | { ok: false; reason: "forbidden" | "invalid" | "missing" | "failed" };

export interface SalonSchedule {
  salon: { id: string; name: string; slug: string };
  ready: boolean;
  enabled: boolean;
  hours: { weekday: number; start: number; end: number }[];
  closures: { id: string; from: string; to: string; start: number; end: number; reason: string }[];
}

// 0010 is not in the generated types yet.
const loose = (db: SupabaseClient<Database>) => db as unknown as SupabaseClient;
const missing = (e: { code?: string } | null) =>
  !!e && ["42703", "42P01", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? "");

function fail(error: unknown): never {
  console.error(error);
  throw new Error("Could not load salon schedule");
}

async function managedSalon(db: SupabaseClient, slug: string) {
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
  return manager ? (salon as { id: string; name: string; slug: string }) : null;
}

/** The salon's schedule for its manager, or null for anyone else. Past closures are left out. */
export async function loadSalonSchedule(
  base: SupabaseClient<Database>,
  slug: string,
  today: string,
): Promise<SalonSchedule | null> {
  const db = loose(base);
  const salon = await managedSalon(db, slug);
  if (!salon) return null;
  const [flag, hours, closures] = await Promise.all([
    db.from("salons").select("operating_hours_enabled").eq("id", salon.id).maybeSingle(),
    db.from("salon_hours").select("weekday, start_min, end_min").eq("salon_id", salon.id),
    db
      .from("salon_closures")
      .select("id, start_day, end_day, start_min, end_min, reason")
      .eq("salon_id", salon.id)
      .gte("end_day", today)
      .order("start_day"),
  ]);
  if (missing(flag.error) || missing(hours.error) || missing(closures.error))
    return { salon, ready: false, enabled: false, hours: [], closures: [] };
  for (const r of [flag, hours, closures]) if (r.error) fail(r.error);
  type H = { weekday: number; start_min: number; end_min: number };
  type C = {
    id: string;
    start_day: string;
    end_day: string;
    start_min: number;
    end_min: number;
    reason: string;
  };
  return {
    salon,
    ready: true,
    enabled: !!(flag.data as { operating_hours_enabled?: boolean } | null)?.operating_hours_enabled,
    hours: (hours.data as H[])
      .map((h) => ({ weekday: h.weekday, start: h.start_min, end: h.end_min }))
      .sort((a, b) => a.weekday - b.weekday || a.start - b.start),
    closures: (closures.data as C[]).map((c) => ({
      id: c.id,
      from: c.start_day,
      to: c.end_day,
      start: c.start_min,
      end: c.end_min,
      reason: c.reason,
    })),
  };
}

/** Same rules the database applies, so the manager gets a clear answer before a write. */
export function closureProblem(c: {
  from: string;
  to: string;
  start: number;
  end: number;
  reason: string;
}) {
  if (c.to < c.from) return "dates";
  const span = (Date.parse(`${c.to}T00:00:00Z`) - Date.parse(`${c.from}T00:00:00Z`)) / 86_400_000;
  if (span > 366) return "too_long";
  if (c.start < 0 || c.end > 1440 || c.end <= c.start || c.start % 5 !== 0 || c.end % 5 !== 0)
    return "hours";
  if (c.reason.trim().length > REASON_MAX) return "reason";
  return null;
}

export async function saveSalonScheduleChange(
  base: SupabaseClient<Database>,
  slug: string,
  change: SalonScheduleChange,
): Promise<SalonScheduleResult> {
  const db = loose(base);
  const salon = await managedSalon(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  let call;
  switch (change.kind) {
    case "enable":
      call = db.rpc("set_salon_hours_enabled", { _salon: salon.id, _enabled: change.enabled });
      break;
    case "setWeekday": {
      const checked = checkWindows(change.windows);
      if (!checked.ok) return { ok: false, reason: "invalid" };
      call = db.rpc("replace_salon_weekday_hours", {
        _salon: salon.id,
        _weekday: change.weekday,
        _windows: checked.windows,
      });
      break;
    }
    case "addClosure":
      if (closureProblem(change)) return { ok: false, reason: "invalid" };
      call = db.rpc("add_salon_closure", {
        _salon: salon.id,
        _from: change.from,
        _to: change.to,
        _start: change.start,
        _end: change.end,
        _reason: change.reason.trim(),
      });
      break;
    case "removeClosure":
      call = db.rpc("remove_salon_closure", { _salon: salon.id, _closure: change.id });
      break;
  }
  const { error } = await call;
  if (!error) return { ok: true };
  if (missing(error)) return { ok: false, reason: "missing" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "22023" || error.code === "23P01") return { ok: false, reason: "invalid" };
  console.error(error);
  return { ok: false, reason: "failed" };
}
