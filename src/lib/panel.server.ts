import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canChangeStatus, isBookingStatus, type BookingStatus } from "./booking-status";

/** Every helper here takes the signed-in caller's client, so row-level security applies. */
type Db = SupabaseClient<Database>;

export type SettingsChange =
  | { target: "salon"; field: "parallelEnabled" | "showDurations"; value: boolean }
  | { target: "service" | "specialist"; id: string; value: boolean };

function fail(error: { message: string } | null): never {
  console.error(error);
  throw new Error("Could not load panel data");
}

export async function listManagedSalons(db: Db) {
  const { data, error } = await db
    .from("salon_members")
    .select("salons(name, slug, city)")
    .order("created_at");
  if (error) fail(error);
  return data.flatMap((row) => (row.salons ? [row.salons] : []));
}

/** The salon behind a slug, only when the caller manages it. */
async function managedSalon(db: Db, slug: string) {
  const { data: salon, error } = await db
    .from("salons")
    .select("id, name, slug, parallel_enabled, show_durations")
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail(error);
  if (!salon) return null;
  const { data: allowed, error: roleError } = await db.rpc("is_salon_manager", { _salon: salon.id });
  if (roleError) fail(roleError);
  return allowed ? salon : null;
}

export async function loadSalonSettings(db: Db, slug: string) {
  const salon = await managedSalon(db, slug);
  if (!salon) return null;
  const [lines, services, specialists] = await Promise.all([
    db.from("lines").select("id, name").eq("salon_id", salon.id).order("sort"),
    db.from("services").select("id, line_id, name, allows_parallel").eq("salon_id", salon.id).order("sort"),
    db.from("specialists").select("id, name, title, allows_parallel").eq("salon_id", salon.id).order("name"),
  ]);
  if (lines.error) fail(lines.error);
  if (services.error) fail(services.error);
  if (specialists.error) fail(specialists.error);
  return {
    salon: {
      name: salon.name,
      slug: salon.slug,
      parallelEnabled: salon.parallel_enabled,
      showDurations: salon.show_durations,
    },
    lines: lines.data,
    services: services.data.map((s) => ({
      id: s.id,
      lineId: s.line_id,
      name: s.name,
      parallel: s.allows_parallel,
    })),
    specialists: specialists.data.map((s) => ({
      id: s.id,
      name: s.name,
      title: s.title,
      parallel: s.allows_parallel,
    })),
  };
}

export type SaveResult = { ok: true } | { ok: false; reason: "forbidden" | "failed" };

export async function saveSettingsChange(db: Db, slug: string, change: SettingsChange): Promise<SaveResult> {
  const salon = await managedSalon(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  // The database policies repeat this check; a write that touches no row was refused there.
  const result =
    change.target === "salon"
      ? await db
          .from("salons")
          .update(
            change.field === "parallelEnabled"
              ? { parallel_enabled: change.value }
              : { show_durations: change.value },
          )
          .eq("id", salon.id)
          .select("id")
      : await db
          .from(change.target === "service" ? "services" : "specialists")
          .update({ allows_parallel: change.value })
          .eq("id", change.id)
          .eq("salon_id", salon.id)
          .select("id");
  if (result.error) {
    console.error(result.error);
    return { ok: false, reason: "failed" };
  }
  return result.data.length === 1 ? { ok: true } : { ok: false, reason: "forbidden" };
}

/** A salon's visits on one day with their services, or null when the caller does not manage it. */
export async function loadDayBookings(db: Db, slug: string, day: string) {
  const salon = await managedSalon(db, slug);
  if (!salon) return null;
  const { data, error } = await db
    .from("bookings")
    .select(
      "id, code, customer_name, customer_phone, status, total, booking_items(start_min, end_min, price, services(name), specialists(name))",
    )
    .eq("salon_id", salon.id)
    .eq("day", day)
    .order("created_at");
  if (error) fail(error);
  const bookings = data
    .map((b) => {
      const items = b.booking_items
        .map((i) => ({
          start: i.start_min,
          end: i.end_min,
          price: i.price,
          service: i.services?.name ?? "",
          specialist: i.specialists?.name ?? "",
        }))
        .sort((a, z) => a.start - z.start);
      return {
        id: b.id,
        code: b.code,
        name: b.customer_name,
        phone: b.customer_phone,
        status: isBookingStatus(b.status) ? b.status : ("confirmed" as const),
        total: b.total,
        start: Math.min(...items.map((i) => i.start)),
        end: Math.max(...items.map((i) => i.end)),
        items,
      };
    })
    .sort((a, z) => a.start - z.start);
  return { salon: { name: salon.name, slug: salon.slug }, day, bookings };
}

export async function changeBookingStatus(
  db: Db,
  slug: string,
  bookingId: string,
  status: BookingStatus,
): Promise<SaveResult> {
  const salon = await managedSalon(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  const { data: current, error } = await db
    .from("bookings")
    .select("status")
    .eq("id", bookingId)
    .eq("salon_id", salon.id)
    .maybeSingle();
  if (error) {
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  if (!current || !isBookingStatus(current.status) || !canChangeStatus(current.status, status)) {
    return { ok: false, reason: "forbidden" };
  }
  const { data: changed, error: rpcError } = await db.rpc("set_booking_status", {
    p_booking: bookingId,
    p_status: status,
  });
  if (rpcError) {
    console.error(rpcError);
    return { ok: false, reason: "failed" };
  }
  return changed ? { ok: true } : { ok: false, reason: "forbidden" };
}
