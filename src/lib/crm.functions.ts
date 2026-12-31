import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isFeatureEnabled } from "./features";
import {
  addCustomerNote,
  editCustomerNote,
  listSalonCustomers,
  loadSalonCustomer,
  NOTE_MAX,
  removeCustomerNote,
} from "./crm.server";

/*
 * CRM customer foundation (migration 0020): server functions for the salon's front desk. Each runs
 * with the caller's own token; the database checks the salon role and row-level security does the
 * rest. Behind the "crm" feature flag (src/lib/features.ts): while it is off every function answers
 * as if the caller had no access, so nothing calls the 0020 tables on a database without them.
 */
const off = () => !isFeatureEnabled("crm");
const DISABLED = { ok: false as const, reason: "forbidden" as const };

const slug = z.string().min(1).max(60);
const body = z
  .string()
  .min(1)
  .max(NOTE_MAX + 200);

/** The salon's customers with visit counts; null unless the caller is the salon's front desk. */
export const getSalonCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, search: z.string().max(60).default("") }).parse(d))
  .handler(async ({ data, context }) =>
    off() ? null : listSalonCustomers(context.supabase, data.slug, data.search),
  );

/** One customer's visits (from the real bookings) and the salon's private notes. */
export const getSalonCustomer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, customerId: z.guid() }).parse(d))
  .handler(async ({ data, context }) =>
    off() ? null : loadSalonCustomer(context.supabase, data.slug, data.customerId, context.userId),
  );

export const addSalonCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, customerId: z.guid(), body }).parse(d))
  .handler(async ({ data, context }) =>
    off() ? DISABLED : addCustomerNote(context.supabase, data.slug, data.customerId, data.body),
  );

export const editSalonCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ noteId: z.guid(), body }).parse(d))
  .handler(async ({ data, context }) =>
    off() ? DISABLED : editCustomerNote(context.supabase, data.noteId, data.body, context.userId),
  );

export const removeSalonCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ noteId: z.guid() }).parse(d))
  .handler(async ({ data, context }) =>
    off() ? DISABLED : removeCustomerNote(context.supabase, data.noteId, context.userId),
  );
