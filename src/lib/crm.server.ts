import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { NOTE_MAX } from "./crm-rules";

/*
 * CRM customer foundation (migration 0020). Every call uses the signed-in caller's client: the
 * database decides who is the salon's front desk (active owner / manager / receptionist) and row-level
 * security keeps other salons' customers and notes out. Nothing here trusts the browser for the salon,
 * the caller's role or a note's author. Visit history is read from the real bookings, never copied.
 */

type Db = SupabaseClient<Database>;

export { NOTE_MAX };

export interface CrmCustomer {
  id: string;
  name: string;
  phone: string;
  hasAccount: boolean;
  visits: number;
  completed: number;
  lastDay: string | null;
}

export interface CrmVisitItem {
  service: string;
  specialist: string;
  start: number;
  end: number;
  price: number;
}

export interface CrmVisit {
  bookingId: string;
  code: string;
  day: string;
  status: string;
  total: number;
  start: number | null;
  items: CrmVisitItem[];
}

export interface CrmNote {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  mine: boolean;
}

export type NoteResult =
  | { ok: true; id: string }
  | { ok: false; reason: "forbidden" | "invalid" | "not_found" | "failed" };

function fail(error: unknown): never {
  console.error("[crm]", (error as { code?: string })?.code ?? "error");
  throw new Error("CRM request failed");
}

/** A note body as it is stored: trimmed, 1..2000 characters; null when it is not acceptable. */
export function cleanNote(body: string): string | null {
  const text = body.trim();
  return text.length >= 1 && text.length <= NOTE_MAX ? text : null;
}

/** The salon by slug when the caller is its front desk, else null. */
async function frontDeskSalon(db: Db, slug: string) {
  const { data: salon, error } = await db
    .from("salons")
    .select("id, name, slug")
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail(error);
  if (!salon) return null;
  const { data: allowed, error: roleError } = await db.rpc("is_salon_front_desk", {
    _salon: salon.id,
  });
  if (roleError) fail(roleError);
  return allowed ? salon : null;
}

/** The salon's customers (search by name or mobile), or null unless the caller is its front desk. */
export async function listSalonCustomers(db: Db, slug: string, search: string) {
  const salon = await frontDeskSalon(db, slug);
  if (!salon) return null;
  const term = search.trim();
  const { data, error } = await db.rpc("salon_customer_list", {
    _salon: salon.id,
    _limit: 100,
    ...(term ? { _search: term } : {}),
  });
  if (error) fail(error);
  const customers: CrmCustomer[] = (data ?? []).map((r) => ({
    id: r.id,
    name: r.display_name,
    phone: r.phone,
    hasAccount: r.has_account,
    visits: r.visits,
    completed: r.completed,
    lastDay: r.last_day,
  }));
  return { salon, customers };
}

/** One customer of the salon with their visits and the salon's private notes, or null. */
export async function loadSalonCustomer(db: Db, slug: string, customerId: string, me: string) {
  const salon = await frontDeskSalon(db, slug);
  if (!salon) return null;
  const { data: customer, error } = await db
    .from("salon_customers")
    .select("id, display_name, phone_key, user_id")
    .eq("id", customerId)
    .eq("salon_id", salon.id)
    .maybeSingle();
  if (error) fail(error);
  if (!customer) return null;
  const [visits, notes, manager] = await Promise.all([
    db.rpc("salon_customer_visits", { _customer: customer.id }),
    db
      .from("salon_customer_notes")
      .select("id, body, created_at, updated_at, author_user_id")
      .eq("customer_id", customer.id)
      .eq("salon_id", salon.id)
      .order("created_at", { ascending: false }),
    db.rpc("is_salon_manager", { _salon: salon.id }),
  ]);
  if (visits.error) fail(visits.error);
  if (notes.error) fail(notes.error);
  if (manager.error) fail(manager.error);
  return {
    salon,
    customer: {
      id: customer.id,
      name: customer.display_name,
      phone: customer.phone_key,
      hasAccount: customer.user_id !== null,
    },
    canManageNotes: manager.data === true,
    visits: (visits.data ?? []).map((v): CrmVisit => ({
      bookingId: v.booking_id,
      code: v.code,
      day: v.day,
      status: v.status,
      total: v.total,
      start: v.start_min,
      items: ((v.items ?? []) as Record<string, unknown>[]).map((i) => ({
        service: String(i["service"] ?? ""),
        specialist: String(i["specialist"] ?? ""),
        start: Number(i["start_min"]),
        end: Number(i["end_min"]),
        price: Number(i["price"]),
      })),
    })),
    notes: (notes.data ?? []).map((n): CrmNote => ({
      id: n.id,
      body: n.body,
      createdAt: n.created_at,
      updatedAt: n.updated_at,
      mine: n.author_user_id === me,
    })),
  };
}

/** A private note about a customer of the salon; the database sets the author to the caller. */
export async function addCustomerNote(
  db: Db,
  slug: string,
  customerId: string,
  body: string,
): Promise<NoteResult> {
  const text = cleanNote(body);
  if (!text) return { ok: false, reason: "invalid" };
  const salon = await frontDeskSalon(db, slug);
  if (!salon) return { ok: false, reason: "forbidden" };
  const { data, error } = await db
    .from("salon_customer_notes")
    .insert({ salon_id: salon.id, customer_id: customerId, body: text })
    .select("id")
    .maybeSingle();
  if (error) {
    // 23503: the customer is not this salon's; 42501: row-level security refused.
    if (error.code === "23503") return { ok: false, reason: "not_found" };
    if (error.code === "42501") return { ok: false, reason: "forbidden" };
    fail(error);
  }
  return data ? { ok: true, id: data.id } : { ok: false, reason: "forbidden" };
}

/** Resolve visibility first, then distinguish a visible but non-editable note from a missing note. */
async function canChangeNote(
  db: Db,
  noteId: string,
  me: string,
): Promise<"allowed" | "forbidden" | "not_found"> {
  const { data: note, error } = await db
    .from("salon_customer_notes")
    .select("id, salon_id, author_user_id")
    .eq("id", noteId)
    .maybeSingle();
  if (error) fail(error);
  if (!note) return "not_found";
  if (note.author_user_id === me) return "allowed";
  const { data: manager, error: roleError } = await db.rpc("is_salon_manager", {
    _salon: note.salon_id,
  });
  if (roleError) fail(roleError);
  return manager === true ? "allowed" : "forbidden";
}

/** Edit a note (its author, or a manager of the salon). */
export async function editCustomerNote(
  db: Db,
  noteId: string,
  body: string,
  me: string,
): Promise<NoteResult> {
  const text = cleanNote(body);
  if (!text) return { ok: false, reason: "invalid" };
  const permission = await canChangeNote(db, noteId, me);
  if (permission !== "allowed") return { ok: false, reason: permission };
  const { data, error } = await db
    .from("salon_customer_notes")
    .update({ body: text })
    .eq("id", noteId)
    .select("id");
  if (error) fail(error);
  return data && data.length === 1 ? { ok: true, id: noteId } : { ok: false, reason: "not_found" };
}

/** Delete a note (its author, or a manager of the salon). */
export async function removeCustomerNote(
  db: Db,
  noteId: string,
  me: string,
): Promise<NoteResult> {
  const permission = await canChangeNote(db, noteId, me);
  if (permission !== "allowed") return { ok: false, reason: permission };
  const { data, error } = await db
    .from("salon_customer_notes")
    .delete()
    .eq("id", noteId)
    .select("id");
  if (error) fail(error);
  return data && data.length === 1 ? { ok: true, id: noteId } : { ok: false, reason: "not_found" };
}
