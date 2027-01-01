import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { toPublicSuggestions, type PublicSuggestion } from "./public-plan";
import {
  findPlans,
  suggest,
  validatePlan,
  type EngineData,
  type SearchOptions,
  type Wanted,
} from "./scheduling/engine";

const TEHRAN_OFFSET_MIN = 210; // Iran has had no daylight saving since 2022.
const BOOKING_HORIZON_DAYS = 14;
const LEAD_TIME_MIN = 30;

function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
          h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

function salonNow() {
  const local = new Date(Date.now() + TEHRAN_OFFSET_MIN * 60_000);
  return {
    day: local.toISOString().slice(0, 10),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

function bookableDays(): string[] {
  const start = new Date(`${salonNow().day}T00:00:00Z`).getTime();
  return Array.from({ length: BOOKING_HORIZON_DAYS }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error || result.data === null) {
    console.error(result.error);
    throw new Error("Could not load salon data");
  }
  return result.data;
}

export async function listSalons() {
  const db = publicClient();
  const rows = check(
    await db.from("salons").select("id, name, slug, tagline, city, address").order("name"),
  );
  if (rows.length === 0) return [];

  // Match the customer catalogue: only services belonging to active/public lines are discoverable.
  const salonIds = rows.map((row) => row.id);
  const [lineResult, serviceResult] = await Promise.all([
    db.from("lines").select("id").in("salon_id", salonIds),
    db.from("services").select("salon_id, line_id, zone").in("salon_id", salonIds),
  ]);
  const activeLineIds = new Set(check(lineResult).map((line) => line.id));
  const categoryByZone: Record<string, string> = {
    hair: "hair",
    face: "skin",
    hands: "nails",
    feet: "nails",
    body: "spa",
  };
  const bySalon = new Map<string, string[]>();
  for (const service of check(serviceResult)) {
    if (!activeLineIds.has(service.line_id)) continue;
    const category = categoryByZone[service.zone];
    if (!category) continue;
    const values = bySalon.get(service.salon_id) ?? [];
    values.push(category);
    bySalon.set(service.salon_id, values);
  }
  return rows.map((row) => ({
    ...row,
    services: [...new Set(bySalon.get(row.id) ?? [])],
  }));
}

export async function loadCatalog(slug: string) {
  const db = publicClient();
  const { data: salon, error } = await db
    .from("salons")
    .select(
      "id, name, slug, tagline, phone, address, city, slot_step_min, parallel_enabled, show_durations, customer_cancel_min_before",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (error) {
    console.error(error);
    throw new Error("Could not load salon data");
  }
  if (!salon) return null;
  const [lines, services, specialists, offers, hours] = await Promise.all([
    db.from("lines").select("id, name").eq("salon_id", salon.id).order("sort"),
    db
      .from("services")
      .select("id, line_id, name, zone, allows_parallel")
      .eq("salon_id", salon.id)
      .order("sort"),
    db
      .from("specialists")
      .select("id, name, title, allows_parallel")
      .eq("salon_id", salon.id)
      .order("name"),
    db
      .from("specialist_services")
      .select("specialist_id, service_id, duration_min, cleanup_min, price")
      .eq("salon_id", salon.id),
    db
      .from("work_hours")
      .select("specialist_id, weekday, start_min, end_min")
      .eq("salon_id", salon.id),
  ]);
  // Only what a customer may book: services of active lines, offers of active specialists and services.
  const lineIds = new Set(check(lines).map((l) => l.id));
  const liveServices = check(services).filter((s) => lineIds.has(s.line_id));
  const serviceIds = new Set(liveServices.map((s) => s.id));
  const specialistIds = new Set(check(specialists).map((s) => s.id));
  const liveOffers = check(offers).filter(
    (o) => serviceIds.has(o.service_id) && specialistIds.has(o.specialist_id),
  );
  return {
    salon: {
      id: salon.id,
      name: salon.name,
      slug: salon.slug,
      tagline: salon.tagline,
      phone: salon.phone,
      address: salon.address,
      city: salon.city,
      step: salon.slot_step_min,
      parallelEnabled: salon.parallel_enabled,
      showDurations: salon.show_durations,
      customerCancelMinBefore: salon.customer_cancel_min_before,
    },
    lines: check(lines),
    services: liveServices.map((s) => ({
      id: s.id,
      lineId: s.line_id,
      name: s.name,
      zone: s.zone,
      parallel: s.allows_parallel,
    })),
    specialists: check(specialists).map((s) => ({
      id: s.id,
      name: s.name,
      title: s.title,
      parallel: s.allows_parallel,
    })),
    offers: liveOffers.map((o) => ({
      specialistId: o.specialist_id,
      serviceId: o.service_id,
      duration: o.duration_min,
      cleanup: o.cleanup_min,
      price: o.price,
    })),
    windows: check(hours).map((h) => ({
      specialistId: h.specialist_id,
      weekday: h.weekday,
      start: h.start_min,
      end: h.end_min,
    })),
    days: bookableDays(),
  };
}

type Catalog = NonNullable<Awaited<ReturnType<typeof loadCatalog>>>;

/** Hours set for single dates (table `work_days`). Until that table exists, no date has its own hours. */
async function loadDayWindows(salonId: string, from: string, to: string) {
  const { data, error } = await publicClient()
    .from("work_days")
    .select("specialist_id, day, start_min, end_min")
    .eq("salon_id", salonId)
    .gte("day", from)
    .lte("day", to);
  if (error) {
    console.error(error);
    throw new Error("Could not load salon data");
  }
  return data.map((d) => ({
    specialistId: d.specialist_id,
    day: d.day,
    start: d.start_min,
    end: d.end_min,
  }));
}

/**
 * The salon's weekly opening windows and closures (migration 0012). Null hours = the salon has not
 * turned its hours on: no salon-wide limit.
 */
async function loadSalonSchedule(salonId: string, from: string, to: string) {
  const db = publicClient();
  const [salon, hours, closed] = await Promise.all([
    db.from("salons").select("operating_hours_enabled").eq("id", salonId).maybeSingle(),
    db.from("salon_hours").select("weekday, start_min, end_min").eq("salon_id", salonId),
    db.rpc("get_salon_closed_intervals", { p_salon: salonId, p_from: from, p_to: to }),
  ]);
  for (const r of [salon, hours, closed]) {
    if (r.error) {
      console.error(r.error);
      throw new Error("Could not load salon data");
    }
  }
  const enabled = salon.data?.operating_hours_enabled ?? false;
  return {
    salonHours: enabled
      ? (hours.data ?? []).map((h) => ({
          weekday: h.weekday,
          start: h.start_min,
          end: h.end_min,
        }))
      : null,
    closures: (closed.data ?? []).map((c) => ({
      day: c.day,
      start: c.start_min,
      end: c.end_min,
    })),
  };
}

async function engineData(catalog: Catalog, from: string, to: string): Promise<EngineData> {
  const [busyResult, dayWindows, schedule] = await Promise.all([
    publicClient().rpc("get_busy_intervals", {
      p_salon: catalog.salon.id,
      p_from: from,
      p_to: to,
    }),
    loadDayWindows(catalog.salon.id, from, to),
    loadSalonSchedule(catalog.salon.id, from, to),
  ]);
  const busy = check(busyResult);
  return {
    salonHours: schedule.salonHours,
    closures: schedule.closures,
    services: catalog.services,
    offers: catalog.offers,
    windows: catalog.windows,
    dayWindows,
    step: catalog.salon.step,
    parallelEnabled: catalog.salon.parallelEnabled,
    soloSpecialists: catalog.specialists.filter((s) => !s.parallel).map((s) => s.id),
    busy: busy.map((b) => ({
      specialistId: b.specialist_id,
      day: b.day,
      start: b.start_min,
      end: b.end_min,
    })),
  };
}

const PERIODS = {
  any: {},
  morning: { startBefore: 12 * 60 },
  afternoon: { startFrom: 12 * 60, startBefore: 16 * 60 },
  evening: { startFrom: 16 * 60 },
} satisfies Record<string, Pick<SearchOptions, "startFrom" | "startBefore">>;
export type Period = keyof typeof PERIODS;

export async function searchSuggestions(input: {
  slug: string;
  wanted: Wanted[];
  day: string | null;
  period: Period;
}): Promise<PublicSuggestion[]> {
  const catalog = await loadCatalog(input.slug);
  if (!catalog) return [];
  const days = input.day ? catalog.days.filter((d) => d === input.day) : catalog.days;
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return [];
  const now = salonNow();
  const data = await engineData(catalog, first, last);
  const plans = findPlans(data, input.wanted, {
    days,
    notBefore: { day: now.day, minute: now.minute + LEAD_TIME_MIN },
    ...PERIODS[input.period],
  });
  return toPublicSuggestions(suggest(plans), catalog.salon.showDurations);
}

export type BookingResult =
  { ok: true; code: string } | { ok: false; reason: "taken" | "invalid" | "failed" };

/** Re-validates a chosen plan with the engine against live data; the result is what may be inserted. */
async function checkedPlan(input: {
  slug: string;
  day: string;
  items: { serviceId: string; specialistId: string; start: number }[];
}) {
  const catalog = await loadCatalog(input.slug);
  if (!catalog || !catalog.days.includes(input.day)) return null;
  const now = salonNow();
  const data = await engineData(catalog, input.day, input.day);
  const checked = validatePlan(data, input.day, input.items, now);
  if (!checked.ok) return { ok: false as const, taken: checked.error === "specialist" };
  return {
    ok: true as const,
    salonId: catalog.salon.id,
    items: checked.plan.items.map((i) => ({
      service_id: i.serviceId,
      specialist_id: i.specialistId,
      start_min: i.start,
      end_min: i.end,
      busy_end_min: i.busyEnd,
      price: i.price,
    })),
  };
}

export type CustomerBookingResult = BookingResult | { ok: false; reason: "profile" | "overlap" };

/**
 * Database refusals the user can act on. Only the salon-hours trigger (0012/0021) maps to "invalid":
 * other check violations are real faults and stay "failed" (and are logged).
 */
export const isSalonHoursViolation = (error: { code?: string; message?: string } | null) =>
  error?.code === "23514" && /outside salon opening hours/i.test(error.message ?? "");
export const isCustomerOverlap = (error: { code?: string; message?: string } | null) =>
  error?.code === "23P01" && /customer booking overlap/i.test(error.message ?? "");

/**
 * Booking from a signed-in customer's account. The user id comes from the verified session (never the
 * browser); the database takes name and phone from that user's profile and links the booking in the
 * same transaction (create_customer_booking, migration 0009).
 */
export async function placeCustomerBooking(input: {
  slug: string;
  day: string;
  items: { serviceId: string; specialistId: string; start: number }[];
  userId: string;
}): Promise<CustomerBookingResult> {
  const plan = await checkedPlan(input);
  if (!plan) return { ok: false, reason: "invalid" };
  if (!plan.ok) return { ok: false, reason: plan.taken ? "taken" : "invalid" };
  // create_customer_booking (migration 0011) is callable only by the server's service client.
  const { data: code, error } = await supabaseAdmin.rpc("create_customer_booking", {
    p_salon: plan.salonId,
    p_day: input.day,
    p_user: input.userId,
    p_items: plan.items,
  });
  if (error || typeof code !== "string") {
    if (isCustomerOverlap(error)) return { ok: false, reason: "overlap" };
    if (error?.code === "23P01") return { ok: false, reason: "taken" };
    if (error?.code === "22023") return { ok: false, reason: "profile" };
    if (isSalonHoursViolation(error)) return { ok: false, reason: "invalid" };
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true, code };
}

export async function placeBooking(input: {
  slug: string;
  day: string;
  items: { serviceId: string; specialistId: string; start: number }[];
  name: string;
  phone: string;
}): Promise<BookingResult> {
  const catalog = await loadCatalog(input.slug);
  if (!catalog || !catalog.days.includes(input.day)) return { ok: false, reason: "invalid" };
  const now = salonNow();
  const data = await engineData(catalog, input.day, input.day);
  const checked = validatePlan(data, input.day, input.items, now);
  if (!checked.ok) {
    return { ok: false, reason: checked.error === "specialist" ? "taken" : "invalid" };
  }
  // Privileged insert: the plan was fully re-validated above, and the database
  // itself refuses a second booking for the same specialist and time.
  const { data: code, error } = await supabaseAdmin.rpc("create_booking", {
    p_salon: catalog.salon.id,
    p_day: input.day,
    p_name: input.name,
    p_phone: input.phone,
    p_items: checked.plan.items.map((i) => ({
      service_id: i.serviceId,
      specialist_id: i.specialistId,
      start_min: i.start,
      end_min: i.end,
      busy_end_min: i.busyEnd,
      price: i.price,
    })),
  });
  if (error || !code) {
    if (error?.code === "23P01") return { ok: false, reason: "taken" };
    if (isSalonHoursViolation(error)) return { ok: false, reason: "invalid" };
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true, code };
}
