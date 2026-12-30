import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  addCustomerNote,
  editCustomerNote,
  listSalonCustomers,
  loadSalonCustomer,
  NOTE_MAX,
  removeCustomerNote,
} from "./crm.server";

/*
 * CRM customer foundation (0019): server functions for the salon's front desk. Each runs with the
 * caller's own token; the database checks the salon role and row-level security does the rest.
 * No UI uses them yet (Phase 1 customer list / Phase 3 customer file build on them).
 */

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
    listSalonCustomers(context.supabase, data.slug, data.search),
  );

/** One customer's visits (from the real bookings) and the salon's private notes. */
export const getSalonCustomer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, customerId: z.guid() }).parse(d))
  .handler(async ({ data, context }) =>
    loadSalonCustomer(context.supabase, data.slug, data.customerId, context.userId),
  );

export const addSalonCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug, customerId: z.guid(), body }).parse(d))
  .handler(async ({ data, context }) =>
    addCustomerNote(context.supabase, data.slug, data.customerId, data.body),
  );

export const editSalonCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ noteId: z.guid(), body }).parse(d))
  .handler(async ({ data, context }) => editCustomerNote(context.supabase, data.noteId, data.body));

export const removeSalonCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ noteId: z.guid() }).parse(d))
  .handler(async ({ data, context }) => removeCustomerNote(context.supabase, data.noteId));
