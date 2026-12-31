import { describe, expect, it } from "vitest";
import {
  addCustomerNote,
  cleanNote,
  editCustomerNote,
  listSalonCustomers,
  loadSalonCustomer,
  removeCustomerNote,
} from "@/lib/crm.server";

/*
 * crm.server with a stand-in for the caller's Supabase client: records every call and answers from
 * a table of canned results. The database rules themselves are checked in
 * docs/schema-proposals/check-0020.mjs (PGlite) and against PostgREST locally.
 */
type Answer = { data?: unknown; error?: { code?: string } | null };
function fakeDb(opts: { frontDesk: boolean; answers?: Record<string, Answer> }) {
  const calls: { op: string; args: unknown }[] = [];
  const answer = (key: string): Answer => opts.answers?.[key] ?? { data: null, error: null };
  const chain = (table: string, op: string, args: unknown) => {
    calls.push({ op: `${table}.${op}`, args });
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "insert", "update", "delete"])
      q[m] = (...a: unknown[]) => {
        calls.push({ op: `${table}.${m}`, args: a });
        return q;
      };
    q["maybeSingle"] = async () => answer(`${table}.${op}`);
    q["then"] = (res: (v: Answer) => unknown) =>
      Promise.resolve(answer(`${table}.${op}`)).then(res);
    return q;
  };
  const db = {
    from: (table: string) => ({
      select: (a: unknown) => chain(table, "select", a),
      insert: (a: unknown) => chain(table, "insert", a),
      update: (a: unknown) => chain(table, "update", a),
      delete: () => chain(table, "delete", null),
    }),
    rpc: async (fn: string, args: unknown) => {
      calls.push({ op: `rpc.${fn}`, args });
      if (fn === "is_salon_front_desk") return { data: opts.frontDesk, error: null };
      return answer(`rpc.${fn}`);
    },
  };
  return { db: db as never, calls };
}

const SALON = { id: "salon-a", name: "سالن الف", slug: "alef" };

describe("CRM customers", () => {
  it("lists customers only for the salon's front desk, mapped from the database rows", async () => {
    const { db, calls } = fakeDb({
      frontDesk: true,
      answers: {
        "salons.select": { data: SALON },
        "rpc.salon_customer_list": {
          data: [
            {
              id: "c1",
              display_name: "سارا",
              phone: "09123456789",
              has_account: true,
              visits: 4,
              completed: 1,
              last_day: "2026-12-28",
            },
          ],
        },
      },
    });
    const r = await listSalonCustomers(db, "alef", " سارا ");
    expect(r?.customers).toEqual([
      {
        id: "c1",
        name: "سارا",
        phone: "09123456789",
        hasAccount: true,
        visits: 4,
        completed: 1,
        lastDay: "2026-12-28",
      },
    ]);
    expect(calls.find((c) => c.op === "rpc.salon_customer_list")?.args).toEqual({
      _salon: "salon-a",
      _limit: 100,
      _search: "سارا",
    });
  });

  it("anyone else gets null and the list is never asked for", async () => {
    const { db, calls } = fakeDb({
      frontDesk: false,
      answers: { "salons.select": { data: SALON } },
    });
    expect(await listSalonCustomers(db, "alef", "")).toBeNull();
    expect(calls.some((c) => c.op === "rpc.salon_customer_list")).toBe(false);
  });

  it("a customer's file: visits from the bookings and notes, with the caller's own notes marked", async () => {
    const { db } = fakeDb({
      frontDesk: true,
      answers: {
        "salons.select": { data: SALON },
        "salon_customers.select": {
          data: { id: "c1", display_name: "سارا", phone_key: "09123456789", user_id: null },
        },
        "rpc.salon_customer_visits": {
          data: [
            {
              booking_id: "b1",
              code: "CRM001",
              day: "2026-11-01",
              status: "completed",
              total: 1000,
              start_min: 600,
              items: [
                { service: "رنگ", specialist: "نگار", start_min: 600, end_min: 660, price: 1000 },
              ],
              created_at: "2026-10-30T10:00:00Z",
            },
          ],
        },
        "salon_customer_notes.select": {
          data: [
            {
              id: "n1",
              body: "پوست حساس",
              created_at: "t",
              updated_at: "t",
              author_user_id: "me",
            },
            { id: "n2", body: "x", created_at: "t", updated_at: "t", author_user_id: "other" },
          ],
        },
      },
    });
    const r = await loadSalonCustomer(db, "alef", "c1", "me");
    expect(r?.customer).toEqual({
      id: "c1",
      name: "سارا",
      phone: "09123456789",
      hasAccount: false,
    });
    expect(r?.visits[0]).toEqual({
      bookingId: "b1",
      code: "CRM001",
      day: "2026-11-01",
      status: "completed",
      total: 1000,
      start: 600,
      items: [{ service: "رنگ", specialist: "نگار", start: 600, end: 660, price: 1000 }],
    });
    expect(r?.notes.map((n) => n.mine)).toEqual([true, false]);
  });

  it("a customer of another salon is not found", async () => {
    const { db } = fakeDb({
      frontDesk: true,
      answers: { "salons.select": { data: SALON }, "salon_customers.select": { data: null } },
    });
    expect(await loadSalonCustomer(db, "alef", "c-other", "me")).toBeNull();
  });
});

describe("CRM private notes", () => {
  it("trims and bounds the note text", () => {
    expect(cleanNote("  ترجیح رنگ ملایم  ")).toBe("ترجیح رنگ ملایم");
    expect(cleanNote("   ")).toBeNull();
    expect(cleanNote("x".repeat(2001))).toBeNull();
  });

  it("writes only salon, customer and text; the author is set by the database", async () => {
    const { db, calls } = fakeDb({
      frontDesk: true,
      answers: {
        "salons.select": { data: SALON },
        "salon_customer_notes.insert": { data: { id: "n9" } },
      },
    });
    expect(await addCustomerNote(db, "alef", "c1", " یادداشت ")).toEqual({ ok: true, id: "n9" });
    expect(calls.find((c) => c.op === "salon_customer_notes.insert")?.args).toEqual({
      salon_id: "salon-a",
      customer_id: "c1",
      body: "یادداشت",
    });
  });

  it("refuses without the front-desk role and before any write", async () => {
    const { db, calls } = fakeDb({
      frontDesk: false,
      answers: { "salons.select": { data: SALON } },
    });
    expect(await addCustomerNote(db, "alef", "c1", "x")).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(calls.some((c) => c.op === "salon_customer_notes.insert")).toBe(false);
  });

  it("a customer of another salon (foreign key) is not found; RLS refusal is forbidden", async () => {
    for (const [code, reason] of [
      ["23503", "not_found"],
      ["42501", "forbidden"],
    ] as const) {
      const { db } = fakeDb({
        frontDesk: true,
        answers: {
          "salons.select": { data: SALON },
          "salon_customer_notes.insert": { data: null, error: { code } },
        },
      });
      expect(await addCustomerNote(db, "alef", "c1", "x")).toEqual({ ok: false, reason });
    }
  });

  it("returns forbidden for a visible note owned by another staff member", async () => {
    const { db, calls } = fakeDb({
      frontDesk: true,
      answers: {
        "salon_customer_notes.select": {
          data: { id: "n1", salon_id: "salon-a", author_user_id: "other" },
        },
        "rpc.is_salon_manager": { data: false },
      },
    });
    expect(await editCustomerNote(db, "n1", "تازه", "me")).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await removeCustomerNote(db, "n1", "me")).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(calls.some((c) => c.op === "salon_customer_notes.update")).toBe(false);
    expect(calls.some((c) => c.op === "salon_customer_notes.delete")).toBe(false);
  });

  it("allows the note author and an authorized manager to change notes", async () => {
    const author = fakeDb({
      frontDesk: true,
      answers: {
        "salon_customer_notes.select": {
          data: { id: "n1", salon_id: "salon-a", author_user_id: "me" },
        },
        "salon_customer_notes.update": { data: [{ id: "n1" }] },
        "salon_customer_notes.delete": { data: [{ id: "n1" }] },
      },
    });
    expect(await editCustomerNote(author.db, "n1", "ویرایش", "me")).toEqual({
      ok: true,
      id: "n1",
    });
    expect(await removeCustomerNote(author.db, "n1", "me")).toEqual({
      ok: true,
      id: "n1",
    });

    const manager = fakeDb({
      frontDesk: true,
      answers: {
        "salon_customer_notes.select": {
          data: { id: "n2", salon_id: "salon-a", author_user_id: "other" },
        },
        "rpc.is_salon_manager": { data: true },
        "salon_customer_notes.delete": { data: [{ id: "n2" }] },
      },
    });
    expect(await removeCustomerNote(manager.db, "n2", "manager")).toEqual({
      ok: true,
      id: "n2",
    });
  });

  it("keeps an invisible or missing note as not_found and rejects invalid text", async () => {
    const { db } = fakeDb({
      frontDesk: true,
      answers: { "salon_customer_notes.select": { data: null } },
    });
    expect(await editCustomerNote(db, "n1", "تازه", "me")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await removeCustomerNote(db, "n1", "me")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await editCustomerNote(db, "n1", " ", "me")).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});
