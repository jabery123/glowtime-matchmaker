/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server side of the homepage content management (migration 0022).
 * Runs with the signed-in user's own Supabase client: row level security allows only a platform
 * admin to write, and publishing or restoring goes through a database function that checks
 * is_platform_admin() again. Salon owners have no path to this content.
 *
 * The generated Supabase types do not know the 0022 tables yet, so the client is handled loosely
 * until the types are regenerated after the migration is applied.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FEATURED_LIMIT_MAX,
  MAX_ITEMS,
  MAX_SECTIONS,
  SECTION_KINDS,
  type SectionData,
  type SectionKind,
} from "./site-sections";

export type HomeSection = {
  id: string;
  kind: SectionKind;
  title: string | null;
  subtitle: string | null;
  body: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_href: string | null;
  enabled: boolean;
  sort: number;
  data: SectionData;
};

export type FeaturedSalon = {
  salon_id: string;
  tier: "featured" | "vip";
  sort: number;
  slug: string;
  name: string;
  city: string | null;
  tagline: string | null;
};

export type SiteVersion = {
  id: string;
  status: "draft" | "published" | "archived";
  note: string | null;
  created_at: string;
  published_at: string | null;
};

export type SiteResult = { ok: true } | { ok: false; reason: "forbidden" | "invalid" | "failed" };

type SectionChangeItem = { title: string; note?: string | undefined };
type SectionChangeData = {
  items?: SectionChangeItem[] | undefined;
  steps?: SectionChangeItem[] | undefined;
  limit?: number | undefined;
  allHref?: string | undefined;
  allLabel?: string | undefined;
  primaryLabel?: string | undefined;
  primaryHref?: string | undefined;
  secondaryLabel?: string | undefined;
  secondaryHref?: string | undefined;
};

export type HomeSectionChanges = {
  title?: string | null | undefined;
  subtitle?: string | null | undefined;
  body?: string | null | undefined;
  image_url?: string | null | undefined;
  cta_label?: string | null | undefined;
  cta_href?: string | null | undefined;
  enabled?: boolean | undefined;
  data?: SectionChangeData | undefined;
};

const db = (client: SupabaseClient) => client as any;

export async function isPlatformAdmin(client: SupabaseClient): Promise<boolean> {
  const { data } = await db(client).rpc("is_platform_admin");
  return data === true;
}

const toSection = (row: any): HomeSection => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  subtitle: row.subtitle,
  body: row.body,
  image_url: row.image_url,
  cta_label: row.cta_label,
  cta_href: row.cta_href,
  enabled: row.enabled !== false,
  sort: Number(row.sort ?? 0),
  data: (row.data ?? {}) as SectionData,
});

async function readSections(client: SupabaseClient, versionId: string): Promise<HomeSection[]> {
  const { data, error } = await db(client)
    .from("site_sections")
    .select("id, kind, title, subtitle, body, image_url, cta_label, cta_href, enabled, sort, data")
    .eq("version_id", versionId)
    .order("sort", { ascending: true });
  if (error) {
    console.error(error);
    return [];
  }
  return (data ?? []).map(toSection);
}

async function readFeatured(client: SupabaseClient, versionId: string): Promise<FeaturedSalon[]> {
  const { data, error } = await db(client)
    .from("site_featured_salons")
    .select("salon_id, tier, sort, salons ( slug, name, city, tagline )")
    .eq("version_id", versionId)
    .order("sort", { ascending: true });
  if (error) {
    console.error(error);
    return [];
  }
  return (data ?? []).map((row: any) => ({
    salon_id: row.salon_id,
    tier: row.tier === "vip" ? "vip" : "featured",
    sort: Number(row.sort ?? 0),
    slug: row.salons?.slug ?? "",
    name: row.salons?.name ?? "",
    city: row.salons?.city ?? null,
    tagline: row.salons?.tagline ?? null,
  }));
}

/** The page every visitor sees: the published snapshot only. */
export async function loadPublishedHome(client: SupabaseClient) {
  const { data: version } = await db(client)
    .from("site_versions")
    .select("id")
    .eq("status", "published")
    .maybeSingle();
  if (!version) {
    return { sections: [] as HomeSection[], featured: [] as FeaturedSalon[], versionId: null };
  }
  return {
    sections: (await readSections(client, version.id)).filter((section) => section.enabled),
    featured: await readFeatured(client, version.id),
    versionId: version.id as string,
  };
}

/** The editable draft; null unless the caller is a platform admin. */
export async function loadDraftHome(client: SupabaseClient) {
  if (!(await isPlatformAdmin(client))) return null;
  const { data: version } = await db(client)
    .from("site_versions")
    .select("id, note")
    .eq("status", "draft")
    .maybeSingle();
  if (!version) return null;
  const { data: versions } = await db(client)
    .from("site_versions")
    .select("id, status, note, created_at, published_at")
    .order("created_at", { ascending: false })
    .limit(20);
  return {
    draftId: version.id as string,
    sections: await readSections(client, version.id),
    featured: await readFeatured(client, version.id),
    versions: ((versions ?? []) as any[]).map((row) => ({
      id: row.id,
      status: row.status,
      note: row.note,
      created_at: row.created_at,
      published_at: row.published_at,
    })) as SiteVersion[],
  };
}

async function draftId(client: SupabaseClient): Promise<string | null> {
  const { data } = await db(client)
    .from("site_versions")
    .select("id")
    .eq("status", "draft")
    .maybeSingle();
  return data?.id ?? null;
}

const clean = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text.length === 0 ? null : text;
};

export async function createSection(
  client: SupabaseClient,
  input: { kind: SectionKind; title?: string | null },
): Promise<SiteResult & { id?: string }> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  if (!SECTION_KINDS.includes(input.kind)) return { ok: false, reason: "invalid" };
  const version = await draftId(client);
  if (!version) return { ok: false, reason: "invalid" };
  const { count } = await db(client)
    .from("site_sections")
    .select("id", { count: "exact", head: true })
    .eq("version_id", version);
  if ((count ?? 0) >= MAX_SECTIONS) return { ok: false, reason: "invalid" };
  const { data, error } = await db(client)
    .from("site_sections")
    .insert({
      version_id: version,
      kind: input.kind,
      title: clean(input.title) ?? "",
      enabled: true,
      sort: (count ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error) {
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true, id: data.id as string };
}

export async function updateSection(
  client: SupabaseClient,
  input: {
    id: string;
    changes: HomeSectionChanges;
  },
): Promise<SiteResult> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  const patch: Record<string, unknown> = {};
  for (const key of ["title", "subtitle", "body", "image_url", "cta_label", "cta_href"] as const) {
    if (key in input.changes) patch[key] = clean(input.changes[key]);
  }
  if (typeof input.changes.enabled === "boolean") patch["enabled"] = input.changes.enabled;
  if (input.changes.data) {
    const items = Array.isArray(input.changes.data.items)
      ? input.changes.data.items.slice(0, MAX_ITEMS)
      : undefined;
    const steps = Array.isArray(input.changes.data.steps)
      ? input.changes.data.steps.slice(0, MAX_ITEMS)
      : undefined;
    patch["data"] = {
      ...input.changes.data,
      ...(items ? { items } : {}),
      ...(steps ? { steps } : {}),
    };
  }
  if (Object.keys(patch).length === 0) return { ok: false, reason: "invalid" };
  const { error } = await db(client).from("site_sections").update(patch).eq("id", input.id);
  if (error) {
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true };
}

export async function deleteSection(client: SupabaseClient, id: string): Promise<SiteResult> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  const { error } = await db(client).from("site_sections").delete().eq("id", id);
  if (error) {
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true };
}

export async function reorderSections(client: SupabaseClient, ids: string[]): Promise<SiteResult> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  const version = await draftId(client);
  if (!version) return { ok: false, reason: "invalid" };
  for (let index = 0; index < ids.length; index += 1) {
    const { error } = await db(client)
      .from("site_sections")
      .update({ sort: index + 1 })
      .eq("id", ids[index])
      .eq("version_id", version);
    if (error) {
      console.error(error);
      return { ok: false, reason: "failed" };
    }
  }
  return { ok: true };
}

export async function setFeaturedSalons(
  client: SupabaseClient,
  rows: { salon_id: string; tier: "featured" | "vip" }[],
): Promise<SiteResult> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  const version = await draftId(client);
  if (!version) return { ok: false, reason: "invalid" };
  if (rows.length > FEATURED_LIMIT_MAX) return { ok: false, reason: "invalid" };
  const { error: clearError } = await db(client)
    .from("site_featured_salons")
    .delete()
    .eq("version_id", version);
  if (clearError) {
    console.error(clearError);
    return { ok: false, reason: "failed" };
  }
  if (rows.length === 0) return { ok: true };
  const { error } = await db(client)
    .from("site_featured_salons")
    .insert(
      rows.map((row, index) => ({
        version_id: version,
        salon_id: row.salon_id,
        tier: row.tier,
        sort: index + 1,
      })),
    );
  if (error) {
    console.error(error);
    return { ok: false, reason: "failed" };
  }
  return { ok: true };
}

export async function publishDraft(
  client: SupabaseClient,
  note: string | null,
): Promise<SiteResult> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  const { error } = await db(client).rpc("site_publish", { p_note: clean(note) });
  if (error) {
    console.error(error);
    return { ok: false, reason: error.code === "42501" ? "forbidden" : "failed" };
  }
  return { ok: true };
}

export async function restoreVersion(
  client: SupabaseClient,
  versionId: string,
): Promise<SiteResult> {
  if (!(await isPlatformAdmin(client))) return { ok: false, reason: "forbidden" };
  const { error } = await db(client).rpc("site_restore", { p_version: versionId });
  if (error) {
    console.error(error);
    return { ok: false, reason: error.code === "42501" ? "forbidden" : "failed" };
  }
  return { ok: true };
}
