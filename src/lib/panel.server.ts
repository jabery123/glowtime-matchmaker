import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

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
