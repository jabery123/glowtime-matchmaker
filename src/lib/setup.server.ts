import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { computeSetup, type SetupPlan } from "./setup-status";

type Db = SupabaseClient<Database>;

/**
 * Salon columns read here live in migrations 0009-0012; the generated types can lag behind
 * them, so the row is read as a local shape until types.ts is regenerated.
 */
type SalonRow = {
  id: string;
  name: string | null;
  slug: string;
  city: string | null;
  address: string | null;
  slot_step_min: number | null;
  customer_cancel_min_before: number | null;
  operating_hours_enabled: boolean | null;
};

type CountBuilder = PromiseLike<{ count: number | null; error: { message: string } | null }> & {
  eq: (column: string, value: string) => CountBuilder;
};

/** Tables added after the last types.ts generation are counted through this narrow cast. */
function counter(db: Db, table: string) {
  const client = db as unknown as {
    from: (name: string) => {
      select: (columns: string, options: { count: "exact"; head: true }) => CountBuilder;
    };
  };
  return client.from(table).select("id", { count: "exact", head: true });
}

/** A table that is not deployed yet counts as zero instead of breaking the whole dashboard. */
async function safeCount(query: CountBuilder): Promise<number> {
  const { count, error } = await query;
  return error ? 0 : (count ?? 0);
}

function fail(error: { message: string }): never {
  console.error(error);
  throw new Error("Could not load setup status");
}

/** The setup plan of one salon, or null when the caller may not manage it. */
export async function loadSalonSetup(db: Db, slug: string): Promise<SetupPlan | null> {
  const { data: salonData, error: salonError } = await db
    .from("salons")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (salonError) fail(salonError);
  if (!salonData) return null;
  const salon = salonData as unknown as SalonRow;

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
    db.from("services").select("id, line_id").eq("salon_id", salon.id).eq("is_active", true),
    db.from("specialists").select("id").eq("salon_id", salon.id).eq("is_active", true),
  ]);
  if (lines.error) fail(lines.error);
  if (services.error) fail(services.error);
  if (specialists.error) fail(specialists.error);

  const specialistIds = specialists.data.map((row) => row.id);

  const [offers, hours, timeOff, members] = await Promise.all([
    specialistIds.length === 0
      ? Promise.resolve({ data: [] as { specialist_id: string; price: number | null }[], error: null })
      : db
          .from("specialist_services")
          .select("specialist_id, price")
          .in("specialist_id", specialistIds)
          .eq("is_active", true),
    specialistIds.length === 0
      ? Promise.resolve({ data: [] as { specialist_id: string }[], error: null })
      : db.from("work_hours").select("specialist_id").in("specialist_id", specialistIds),
    db.from("time_off").select("id", { count: "exact", head: true }).eq("salon_id", salon.id),
    db.from("salon_members").select("id", { count: "exact", head: true }).eq("salon_id", salon.id),
  ]);
  if (offers.error) fail(offers.error);
  if (hours.error) fail(hours.error);
  if (timeOff.error) fail(timeOff.error);
  if (members.error) fail(members.error);

  const [stations, salonHourDays, dayOverrides, pendingInvites] = await Promise.all([
    safeCount(counter(db, "stations").eq("salon_id", salon.id)),
    safeCount(counter(db, "salon_hours").eq("salon_id", salon.id)),
    safeCount(counter(db, "work_days").eq("salon_id", salon.id)),
    safeCount(counter(db, "salon_members").eq("salon_id", salon.id).eq("status", "invited")),
  ]);

  const offerSpecialists = new Set(offers.data.map((row) => row.specialist_id));
  const hourSpecialists = new Set(hours.data.map((row) => row.specialist_id));

  return computeSetup({
    name: salon.name ?? "",
    city: salon.city ?? "",
    address: salon.address ?? "",
    slotStepMin: salon.slot_step_min ?? 0,
    cancelMinBefore: salon.customer_cancel_min_before ?? null,
    operatingHoursEnabled: salon.operating_hours_enabled === true,
    salonHourDays,
    activeLines: lines.data.length,
    activeServices: services.data.length,
    servicesWithoutLine: services.data.filter((row) => !row.line_id).length,
    activeSpecialists: specialistIds.length,
    offers: offers.data.length,
    offersWithoutPrice: offers.data.filter((row) => row.price === null || row.price === 0).length,
    specialistsWithoutOffer: specialistIds.filter((id) => !offerSpecialists.has(id)).length,
    specialistsWithoutHours: specialistIds.filter((id) => !hourSpecialists.has(id)).length,
    workHourDays: new Set(hours.data.map((row) => row.specialist_id)).size,
    dayOverrides,
    timeOffCount: timeOff.count ?? 0,
    stations,
    memberCount: members.count ?? 0,
    pendingInvites,
  });
}
