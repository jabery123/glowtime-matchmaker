import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { computeSetup, type SetupPlan } from "./setup-status";

type Db = SupabaseClient<Database>;

function fail(error: { message: string }): never {
  // Keep the original database error in server logs; never disguise it as an empty result.
  console.error("Could not load salon setup status:", error);
  throw new Error("Could not load setup status");
}

/** The setup plan of one salon, or null when the caller may not manage it. */
export async function loadSalonSetup(db: Db, slug: string): Promise<SetupPlan | null> {
  const { data: salon, error: salonError } = await db
    .from("salons")
    .select(
      "id,name,slug,city,address,slot_step_min,customer_cancel_min_before,operating_hours_enabled,status,is_active",
    )
    .eq("slug", slug)
    .maybeSingle();

  if (salonError) fail(salonError);
  if (!salon) return null;

  const [role, admin] = await Promise.all([
    db.rpc("my_salon_role", { _salon: salon.id }),
    db.rpc("is_platform_admin"),
  ]);
  if (role.error) fail(role.error);
  if (admin.error) fail(admin.error);

  const manages = role.data === "owner" || role.data === "manager" || admin.data === true;
  if (!manages) return null;

  const [lines, services, specialists] = await Promise.all([
    db.from("lines").select("id").eq("salon_id", salon.id).eq("is_active", true),
    db
      .from("services")
      .select("id,line_id")
      .eq("salon_id", salon.id)
      .eq("is_active", true),
    db.from("specialists").select("id").eq("salon_id", salon.id).eq("is_active", true),
  ]);
  if (lines.error) fail(lines.error);
  if (services.error) fail(services.error);
  if (specialists.error) fail(specialists.error);

  const specialistIds = specialists.data.map((row) => row.id);
  const serviceIds = services.data.map((row) => row.id);
  const activeLineIds = new Set(lines.data.map((row) => row.id));

  const [offers, hours, timeOff, activeMembers, pendingInvites] = await Promise.all([
    specialistIds.length === 0 || serviceIds.length === 0
      ? Promise.resolve({
          data: [] as {
            specialist_id: string;
            service_id: string;
            price: number;
            duration_min: number;
          }[],
          error: null,
        })
      : db
          .from("specialist_services")
          .select("specialist_id,service_id,price,duration_min")
          .in("specialist_id", specialistIds)
          .in("service_id", serviceIds)
          .eq("is_active", true),
    specialistIds.length === 0
      ? Promise.resolve({
          data: [] as { specialist_id: string; weekday: number }[],
          error: null,
        })
      : db
          .from("work_hours")
          .select("specialist_id,weekday")
          .in("specialist_id", specialistIds),
    db.from("time_off").select("id", { count: "exact", head: true }).eq("salon_id", salon.id),
    db
      .from("salon_members")
      .select("id", { count: "exact", head: true })
      .eq("salon_id", salon.id)
      .eq("status", "active"),
    db
      .from("salon_members")
      .select("id", { count: "exact", head: true })
      .eq("salon_id", salon.id)
      .eq("status", "invited"),
  ]);

  if (offers.error) fail(offers.error);
  if (hours.error) fail(hours.error);
  if (timeOff.error) fail(timeOff.error);
  if (activeMembers.error) fail(activeMembers.error);
  if (pendingInvites.error) fail(pendingInvites.error);

  // These tables are part of the applied project schema. A query error is a real failure,
  // not evidence that the salon has zero stations or schedules.
  const [stations, salonHours, dayOverrides] = await Promise.all([
    db
      .from("stations")
      .select("id", { count: "exact", head: true })
      .eq("salon_id", salon.id)
      .eq("is_active", true),
    db.from("salon_hours").select("id", { count: "exact", head: true }).eq("salon_id", salon.id),
    db.from("work_days").select("id", { count: "exact", head: true }).eq("salon_id", salon.id),
  ]);
  if (stations.error) fail(stations.error);
  if (salonHours.error) fail(salonHours.error);
  if (dayOverrides.error) fail(dayOverrides.error);

  const offerSpecialists = new Set(offers.data.map((row) => row.specialist_id));
  const offerServices = new Set(offers.data.map((row) => row.service_id));
  const hourSpecialists = new Set(hours.data.map((row) => row.specialist_id));

  return computeSetup({
    name: salon.name ?? "",
    city: salon.city ?? "",
    address: salon.address ?? "",
    salonStatus: salon.status,
    salonActive: salon.is_active,
    slotStepMin: salon.slot_step_min ?? 0,
    cancelMinBefore: salon.customer_cancel_min_before ?? null,
    operatingHoursEnabled: salon.operating_hours_enabled,
    salonHourDays: salonHours.count ?? 0,
    activeLines: lines.data.length,
    activeServices: services.data.length,
    servicesWithoutLine: services.data.filter(
      (row) => !row.line_id || !activeLineIds.has(row.line_id),
    ).length,
    servicesWithoutSpecialist: services.data.filter((row) => !offerServices.has(row.id)).length,
    activeSpecialists: specialistIds.length,
    offers: offers.data.length,
    offersWithoutPrice: offers.data.filter((row) => row.price <= 0).length,
    offersWithoutDuration: offers.data.filter((row) => row.duration_min <= 0).length,
    specialistsWithoutOffer: specialistIds.filter((id) => !offerSpecialists.has(id)).length,
    specialistsWithoutHours: specialistIds.filter((id) => !hourSpecialists.has(id)).length,
    workHourWeekdays: new Set(hours.data.map((row) => row.weekday)).size,
    dayOverrides: dayOverrides.count ?? 0,
    timeOffCount: timeOff.count ?? 0,
    stations: stations.count ?? 0,
    memberCount: activeMembers.count ?? 0,
    pendingInvites: pendingInvites.count ?? 0,
  });
}
