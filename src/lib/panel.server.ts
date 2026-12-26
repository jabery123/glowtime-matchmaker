import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canChangeStatus, isBookingStatus, type BookingStatus } from "./booking-status";
import { offerProblem, type OfferValues } from "./offer-rules";
import type { Zone } from "./catalog-rules";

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
    .eq("role", "manager")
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
  const { data: allowed, error: roleError } = await db.rpc("is_salon_manager", {
    _salon: salon.id,
  });
  if (roleError) fail(roleError);
  return allowed ? salon : null;
}

/**
 * The salon behind a slug when the caller works its front desk: owner, manager or receptionist
 * (my_salon_role, 0013). Reads still go through RLS: receptionists see bookings once 0018 is applied.
 */
async function frontDeskSalon(db: Db, slug: string) {
  const { data: salon, error } = await db
    .from("salons")
    .select("id, name, slug")
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail(error);
  if (!salon) return null;
  const [role, admin] = await Promise.all([
    db.rpc("my_salon_role", { _salon: salon.id }),
    db.rpc("is_platform_admin"),
  ]);
  if (role.error) fail(role.error);
  if (admin.error) fail(admin.error);
  const deskRole = role.data === "owner" || role.data === "manager" || role.data === "receptionist";
  return deskRole || admin.data === true ? salon : null;
}

export async function loadSalonSettings(db: Db, slug: string) {
  const salon = await managedSalon(db, slug);
  if (!salon) return null;
  const [lines, services, specialists] = await Promise.all([
    db
      .from("lines")
      .select("id, name")
      .eq("salon_id", salon.id)
      .eq("is_active", true)
      .order("sort"),
    db
      .from("services")
      .select("id, line_id, name, allows_parallel")
      .eq("salon_id", salon.id)
      .eq("is_active", true)
      .order("sort"),
    db
      .from("specialists")
      .select("id, name, title, allows_parallel")
      .eq("salon_id", salon.id)
      .eq("is_active", true)
      .order("name"),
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

export async function saveSettingsChange(
  db: Db,
  slug: string,
  change: SettingsChange,
): Promise<SaveResult> {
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
  const salon = await frontDeskSalon(db, slug);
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
  const salon = await frontDeskSalon(db, slug);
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

/** Every specialist's duration, cleanup and price per service, or null when the caller does not manage the salon. */
export async function loadSalonOffers(db: Db, slug: string) {
  const salon = await managedSalon(db, slug);
  if (!salon) return null;
  const [services, specialists, offers] = await Promise.all([
    db
      .from("services")
      .select("id, name")
      .eq("salon_id", salon.id)
      .eq("is_active", true)
      .order("sort"),
    db
      .from("specialists")
      .select("id, name, title")
      .eq("salon_id", salon.id)
      .eq("is_active", true)
      .order("name"),
    db
      .from("specialist_services")
      .select("id, specialist_id, service_id, duration_min, cleanup_min, price")
      .eq("salon_id", salon.id)
      .eq("is_active", true),
  ]);
  if (services.error) fail(services.error);
  if (specialists.error) fail(specialists.error);
  if (offers.error) fail(offers.error);
  const order = new Map(services.data.map((s, i) => [s.id, { name: s.name, sort: i }]));
  return {
    salon: { name: salon.name, slug: salon.slug },
    specialists: specialists.data.map((sp) => ({
      id: sp.id,
      name: sp.name,
      title: sp.title,
      offers: offers.data
        .filter((o) => o.specialist_id === sp.id && order.has(o.service_id))
        .map((o) => ({
          id: o.id,
          service: order.get(o.service_id)?.name ?? "",
          sort: order.get(o.service_id)?.sort ?? 0,
          duration: o.duration_min,
          cleanup: o.cleanup_min,
          price: o.price,
        }))
        .sort((a, z) => a.sort - z.sort),
    })),
  };
}

/** Changes one specialist's duration, cleanup and price for one service. Existing bookings keep their price and times. */
export async function saveOffer(
  db: Db,
  slug: string,
  offerId: string,
  values: OfferValues,
): Promise<SaveResult> {
  const salon = await managedSalon(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  if (offerProblem(values)) return { ok: false, reason: "failed" };
  const { data, error } = await db
    .from("specialist_services")
    .update({ duration_min: values.duration, cleanup_min: values.cleanup, price: values.price })
    .eq("id", offerId)
    .eq("salon_id", salon.id)
    .select("id");
  if (error) {
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return data.length === 1 ? { ok: true } : { ok: false, reason: "forbidden" };
}

export type CatalogChange =
  | { kind: "addLine"; name: string }
  | { kind: "updateLine"; id: string; name: string; active: boolean }
  | { kind: "addService"; lineId: string; name: string; zone: Zone }
  | { kind: "updateService"; id: string; name: string; zone: Zone; active: boolean }
  | { kind: "addSpecialist"; name: string; title: string }
  | { kind: "updateSpecialist"; id: string; name: string; title: string; active: boolean }
  | ({ kind: "addOffer"; specialistId: string; serviceId: string } & OfferValues)
  | { kind: "removeOffer"; offerId: string };

/** Everything a manager sets up, switched-off items included, or null when the caller does not manage the salon. */
export async function loadSalonCatalog(db: Db, slug: string) {
  const salon = await managedSalon(db, slug);
  if (!salon) return null;
  const [lines, services, specialists, offers] = await Promise.all([
    db.from("lines").select("id, name, is_active").eq("salon_id", salon.id).order("sort"),
    db
      .from("services")
      .select("id, line_id, name, zone, is_active")
      .eq("salon_id", salon.id)
      .order("sort"),
    db
      .from("specialists")
      .select("id, name, title, is_active")
      .eq("salon_id", salon.id)
      .order("name"),
    db
      .from("specialist_services")
      .select("id, specialist_id, service_id")
      .eq("salon_id", salon.id)
      .eq("is_active", true),
  ]);
  if (lines.error) fail(lines.error);
  if (services.error) fail(services.error);
  if (specialists.error) fail(specialists.error);
  if (offers.error) fail(offers.error);
  return {
    salon: { name: salon.name, slug: salon.slug },
    lines: lines.data.map((l) => ({
      id: l.id,
      name: l.name,
      active: l.is_active,
      services: services.data
        .filter((s) => s.line_id === l.id)
        .map((s) => ({ id: s.id, name: s.name, zone: s.zone, active: s.is_active })),
    })),
    specialists: specialists.data.map((sp) => ({
      id: sp.id,
      name: sp.name,
      title: sp.title,
      active: sp.is_active,
      offers: offers.data
        .filter((o) => o.specialist_id === sp.id)
        .map((o) => ({ id: o.id, serviceId: o.service_id })),
    })),
  };
}

function saved(result: {
  data: { id: string }[] | null;
  error: { message: string } | null;
}): SaveResult {
  if (result.error || !result.data) {
    console.error(result.error);
    return { ok: false, reason: "failed" };
  }
  // The database policies repeat the manager check; a write that touches no row was refused there.
  return result.data.length === 1 ? { ok: true } : { ok: false, reason: "forbidden" };
}

/** Sort value that puts a new row after the existing ones. */
async function nextSort(db: Db, table: "lines" | "services", salonId: string) {
  const { data } = await db
    .from(table)
    .select("sort")
    .eq("salon_id", salonId)
    .order("sort", { ascending: false })
    .limit(1);
  return (data?.[0]?.sort ?? 0) + 1;
}

/** Adds, renames or switches off lines, services, specialists and what each specialist offers. Nothing is deleted. */
export async function saveCatalogChange(
  db: Db,
  slug: string,
  change: CatalogChange,
): Promise<SaveResult> {
  const salon = await managedSalon(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  const salon_id = salon.id;
  switch (change.kind) {
    case "addLine":
      return saved(
        await db
          .from("lines")
          .insert({ salon_id, name: change.name, sort: await nextSort(db, "lines", salon_id) })
          .select("id"),
      );
    case "updateLine":
      return saved(
        await db
          .from("lines")
          .update({ name: change.name, is_active: change.active })
          .eq("id", change.id)
          .eq("salon_id", salon_id)
          .select("id"),
      );
    case "addService":
      return saved(
        await db
          .from("services")
          .insert({
            salon_id,
            line_id: change.lineId,
            name: change.name,
            zone: change.zone,
            sort: await nextSort(db, "services", salon_id),
          })
          .select("id"),
      );
    case "updateService":
      return saved(
        await db
          .from("services")
          .update({ name: change.name, zone: change.zone, is_active: change.active })
          .eq("id", change.id)
          .eq("salon_id", salon_id)
          .select("id"),
      );
    case "addSpecialist":
      return saved(
        await db
          .from("specialists")
          .insert({ salon_id, name: change.name, title: change.title })
          .select("id"),
      );
    case "updateSpecialist":
      return saved(
        await db
          .from("specialists")
          .update({ name: change.name, title: change.title, is_active: change.active })
          .eq("id", change.id)
          .eq("salon_id", salon_id)
          .select("id"),
      );
    case "addOffer": {
      if (offerProblem(change)) return { ok: false, reason: "failed" };
      const values = {
        duration_min: change.duration,
        cleanup_min: change.cleanup,
        price: change.price,
      };
      // A service removed earlier is still stored switched off; adding it again switches it back on.
      const { data: existing, error } = await db
        .from("specialist_services")
        .select("id")
        .eq("salon_id", salon_id)
        .eq("specialist_id", change.specialistId)
        .eq("service_id", change.serviceId)
        .maybeSingle();
      if (error) return saved({ data: null, error });
      return saved(
        existing
          ? await db
              .from("specialist_services")
              .update({ ...values, is_active: true })
              .eq("id", existing.id)
              .select("id")
          : await db
              .from("specialist_services")
              .insert({
                salon_id,
                specialist_id: change.specialistId,
                service_id: change.serviceId,
                ...values,
              })
              .select("id"),
      );
    }
    case "removeOffer":
      return saved(
        await db
          .from("specialist_services")
          .update({ is_active: false })
          .eq("id", change.offerId)
          .eq("salon_id", salon_id)
          .select("id"),
      );
  }
}
