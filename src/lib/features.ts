/*
 * Central switch for features whose code is merged but which may not run yet (their migration is
 * not applied, an external service is missing, or acceptance is pending). One place, one rule:
 * a feature is ON only when its key is listed in VITE_SALONOS_FEATURES (comma separated) at build
 * time. Nothing listed means everything here is OFF, which is the default for Preview/VPS builds.
 *
 *   crm  Phase 3 customer foundation: needs migration 0020_crm_customer_foundation applied first.
 *
 * See docs/PROJECT_MASTER_PLAN.md ("Feature flags") for what each feature needs before it is enabled.
 */
export const FEATURES = ["crm"] as const;
export type Feature = (typeof FEATURES)[number];

export function parseFeatures(raw: string | undefined | null): ReadonlySet<Feature> {
  const known = new Set<string>(FEATURES);
  return new Set(
    (raw ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s): s is Feature => known.has(s)),
  );
}

const enabled = parseFeatures(import.meta.env["VITE_SALONOS_FEATURES"] as string | undefined);

export const isFeatureEnabled = (feature: Feature) => enabled.has(feature);
