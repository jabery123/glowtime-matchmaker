import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  FIELD_KEY_PATTERN,
  FIELD_KINDS,
  FIELD_STAGES,
  isFileKind,
  labelOk,
  reasonOk,
  trimWs,
} from "./registration-fields";
import {
  createField,
  loadAdminFields,
  reorderFields,
  updateField,
} from "./registration-fields.server";

const fieldKey = z.string().regex(FIELD_KEY_PATTERN);
const label = z
  .string()
  .max(200)
  .transform((s) => trimWs(s))
  .refine(labelOk, "Label must be 2 to 80 characters");
const reason = z
  .string()
  .max(2000)
  .transform((s) => trimWs(s))
  .refine(reasonOk, "A reason of 3 to 500 characters is required");

/** Every registration field with usage counts; null unless the caller is a platform admin. */
export const getAdminFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadAdminFields(context.supabase));

export const createRegistrationField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        key: fieldKey,
        label,
        kind: z.enum(FIELD_KINDS),
        stage: z.enum(FIELD_STAGES),
        requiredToSubmit: z.boolean(),
        requiredToActivate: z.boolean(),
        needsAdminReview: z.boolean(),
        isPrivate: z.boolean(),
        reason,
      })
      .refine((f) => f.isPrivate || !isFileKind(f.kind), "Files are always private")
      .parse(d),
  )
  .handler(async ({ data, context }) => createField(context.supabase, data));

export const updateRegistrationField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        key: fieldKey,
        changes: z
          .object({
            label: label.optional(),
            stage: z.enum(FIELD_STAGES).optional(),
            required_to_submit: z.boolean().optional(),
            required_to_activate: z.boolean().optional(),
            needs_admin_review: z.boolean().optional(),
            is_private: z.boolean().optional(),
            is_active: z.boolean().optional(),
          })
          .strict()
          .refine((c) => Object.keys(c).length > 0, "Nothing to change"),
        reason,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    updateField(context.supabase, {
      key: data.key,
      changes: Object.fromEntries(Object.entries(data.changes).filter(([, v]) => v !== undefined)),
      reason: data.reason,
    }),
  );

export const reorderRegistrationFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        keys: z
          .array(fieldKey)
          .min(1)
          .max(100)
          .refine((k) => new Set(k).size === k.length, "Keys must not repeat"),
        reason,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => reorderFields(context.supabase, data));
