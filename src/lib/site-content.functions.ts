import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_ITEMS, SECTION_KINDS } from "./site-sections";
import {
  createSection,
  deleteSection,
  loadDraftHome,
  loadPublishedHome,
  publishDraft,
  reorderSections,
  restoreVersion,
  setFeaturedSalons,
  updateSection,
} from "./site-content.server";

const text = z.string().max(4000).nullable().optional();
const item = z.object({ title: z.string().max(160), note: z.string().max(400).optional() });
const items = z.array(item).max(MAX_ITEMS);
const data = z
  .object({
    items: items.optional(),
    steps: items.optional(),
    limit: z.number().int().min(1).max(12).optional(),
    allHref: z.string().max(300).optional(),
    allLabel: z.string().max(80).optional(),
    primaryLabel: z.string().max(80).optional(),
    primaryHref: z.string().max(300).optional(),
    secondaryLabel: z.string().max(80).optional(),
    secondaryHref: z.string().max(300).optional(),
  })
  .strict();

function createPublicSupabaseClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required.");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The published homepage; safe for every visitor. */
export const getPublishedHome = createServerFn({ method: "GET" }).handler(async () =>
  loadPublishedHome(createPublicSupabaseClient()),
);

/** The draft and the version history; null unless the caller is a platform admin. */
export const getDraftHome = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadDraftHome(context.supabase));

export const addHomeSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ kind: z.enum(SECTION_KINDS), title: z.string().max(160).optional() }).parse(d),
  )
  .handler(async ({ data: input, context }) =>
    createSection(context.supabase, { kind: input.kind, title: input.title ?? null }),
  );

export const saveHomeSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.guid(),
        changes: z
          .object({
            title: text,
            subtitle: text,
            body: text,
            image_url: text,
            cta_label: text,
            cta_href: text,
            enabled: z.boolean().optional(),
            data: data.optional(),
          })
          .strict(),
      })
      .parse(d),
  )
  .handler(async ({ data: input, context }) => updateSection(context.supabase, input));

export const removeHomeSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.guid() }).parse(d))
  .handler(async ({ data: input, context }) => deleteSection(context.supabase, input.id));

export const orderHomeSections = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ids: z
          .array(z.guid())
          .min(1)
          .max(50)
          .refine((ids) => new Set(ids).size === ids.length, "Ids must not repeat"),
      })
      .parse(d),
  )
  .handler(async ({ data: input, context }) => reorderSections(context.supabase, input.ids));

export const saveFeaturedSalons = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        rows: z
          .array(z.object({ salon_id: z.guid(), tier: z.enum(["featured", "vip"]) }))
          .max(12)
          .refine(
            (rows) => new Set(rows.map((row) => row.salon_id)).size === rows.length,
            "Salons must not repeat",
          ),
      })
      .parse(d),
  )
  .handler(async ({ data: input, context }) => setFeaturedSalons(context.supabase, input.rows));

export const publishHomepage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ note: z.string().max(200).nullable().optional() }).parse(d))
  .handler(async ({ data: input, context }) => publishDraft(context.supabase, input.note ?? null));

export const restoreHomepageVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ versionId: z.guid() }).parse(d))
  .handler(async ({ data: input, context }) => restoreVersion(context.supabase, input.versionId));
