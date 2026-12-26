import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { listMySalons, saveWorkspaceChange } from "@/lib/staff.server";

const SALON = "a0000000-0000-0000-0000-000000000001";
const SP = "d0000000-0000-0000-0000-000000000001";

/** A stand-in for the Supabase client that records every table call and RPC. */
function fakeDb(rpcError: { code: string; message: string } | null = null) {
  const calls: string[] = [];
  const chain = (table: string): unknown => {
    const result =
      table === "salons"
        ? { data: { id: SALON, name: "N", slug: "negar" }, error: null }
        : { data: [], error: null };
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result);
          if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(result);
          if (["insert", "update", "delete", "upsert"].includes(prop))
            calls.push(`${table}.${prop}`);
          return () => proxy;
        },
      },
    );
    return proxy;
  };
  const db = {
    from: (table: string) => chain(table),
    rpc: (name: string) => {
      calls.push(`rpc:${name}`);
      if (name === "is_salon_manager") return Promise.resolve({ data: true, error: null });
      return Promise.resolve({ data: null, error: rpcError });
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, calls };
}

const input = (change: Parameters<typeof saveWorkspaceChange>[1]["change"]) => ({
  slug: "negar",
  email: "owner@example.com",
  specialistId: SP,
  change,
});

describe("specialist workspace saves", () => {
  it("replace a weekday through one transactional function, never delete then insert", async () => {
    const { db, calls } = fakeDb();
    const result = await saveWorkspaceChange(
      db,
      input({ kind: "setWeekday", weekday: 5, windows: [{ start: 540, end: 780 }] }),
    );
    expect(result).toEqual({ ok: true });
    expect(calls).toContain("rpc:replace_weekday_hours");
    expect(calls.filter((c) => c.startsWith("work_hours."))).toEqual([]);
  });

  it("set and clear date hours through one function", async () => {
    const { db, calls } = fakeDb();
    await saveWorkspaceChange(
      db,
      input({ kind: "setDays", days: ["2027-01-10"], windows: [{ start: 600, end: 720 }] }),
    );
    await saveWorkspaceChange(db, input({ kind: "clearDays", days: ["2027-01-10"] }));
    expect(calls.filter((c) => c === "rpc:set_day_hours")).toHaveLength(2);
    expect(calls.filter((c) => c.startsWith("work_days."))).toEqual([]);
  });

  it("define a service in one function call", async () => {
    const { db, calls } = fakeDb();
    const result = await saveWorkspaceChange(
      db,
      input({
        kind: "defineService",
        lineId: null,
        newLine: "Barber",
        name: "Fade",
        zone: "hair",
        duration: 40,
        cleanup: 5,
        price: 250000,
        stationId: null,
      }),
    );
    expect(result).toEqual({ ok: true });
    expect(calls).toContain("rpc:define_specialist_service");
    expect(calls.filter((c) => /^(lines|services|specialist_services)\./.test(c))).toEqual([]);
  });

  it("report the database's refusals instead of success", async () => {
    const forbidden = await saveWorkspaceChange(
      fakeDb({ code: "42501", message: "not allowed" }).db,
      input({ kind: "setWeekday", weekday: 5, windows: [] }),
    );
    expect(forbidden).toEqual({ ok: false, reason: "forbidden" });
    const otherSalon = await saveWorkspaceChange(
      fakeDb({ code: "23514", message: "specialist belongs to another salon" }).db,
      input({ kind: "setWeekday", weekday: 5, windows: [] }),
    );
    expect(otherSalon).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuse overlapping windows before reaching the database", async () => {
    const { db, calls } = fakeDb();
    const result = await saveWorkspaceChange(
      db,
      input({
        kind: "setWeekday",
        weekday: 5,
        windows: [
          { start: 540, end: 800 },
          { start: 780, end: 900 },
        ],
      }),
    );
    expect(result).toEqual({ ok: false, reason: "invalid" });
    expect(calls).not.toContain("rpc:replace_weekday_hours");
  });
});

const OTHER_SP = "d0000000-0000-0000-0000-000000000002";

/** A specialist's view: not a manager, and salon_members answers only with the caller's own row. */
function specialistDb(ownRow: unknown) {
  const calls: string[] = [];
  const filters: Record<string, string[]> = {};
  const chain = (table: string): unknown => {
    const result =
      table === "salons"
        ? { data: { id: SALON, name: "N", slug: "negar" }, error: null }
        : table === "salon_members"
          ? { data: ownRow, error: null }
          : { data: [], error: null };
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result);
          if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(result);
          if (["insert", "update", "delete", "upsert"].includes(prop))
            calls.push(`${table}.${prop}`);
          if (prop === "eq")
            return (col: string, val: string) => {
              (filters[table] ??= []).push(`${col}=${val}`);
              return proxy;
            };
          return () => proxy;
        },
      },
    );
    return proxy;
  };
  const db = {
    from: (table: string) => chain(table),
    rpc: (name: string) => {
      calls.push(`rpc:${name}`);
      if (name === "is_salon_manager") return Promise.resolve({ data: false, error: null });
      return Promise.resolve({ data: null, error: null });
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, calls, filters };
}

const ownLogin = [
  {
    role: "specialist",
    email: "sara@example.com",
    specialist_id: SP,
    can_edit_services: false,
    can_define_services: false,
    can_edit_schedule: true,
    can_edit_time_off: false,
  },
];

describe("a specialist finds their own login", () => {
  it("listMySalons returns the salon with the specialist role", async () => {
    const { db } = specialistDb([
      {
        role: "specialist",
        email: "sara@example.com",
        specialist_id: SP,
        salons: { name: "N", slug: "negar", city: "T" },
      },
      {
        role: "specialist",
        email: "other@example.com",
        specialist_id: OTHER_SP,
        salons: { name: "N", slug: "negar", city: "T" },
      },
    ]);
    const salons = await listMySalons(db, "Sara@Example.com");
    expect(salons).toEqual([
      {
        name: "N",
        slug: "negar",
        city: "T",
        salonStatus: "approved",
        role: "specialist",
        memberRole: "specialist",
        specialistId: SP,
      },
    ]);
  });

  it("salonAccess recognises the specialist and opens their own workspace", async () => {
    const { db, calls, filters } = specialistDb(ownLogin);
    const result = await saveWorkspaceChange(db, {
      slug: "negar",
      email: "sara@example.com",
      specialistId: SP,
      change: { kind: "setWeekday", weekday: 5, windows: [{ start: 540, end: 780 }] },
    });
    expect(result).toEqual({ ok: true });
    expect(calls).toContain("rpc:replace_weekday_hours");
    expect(filters["salon_members"]).toEqual(
      expect.arrayContaining([`salon_id=${SALON}`, "role=specialist"]),
    );
  });

  it("the specialist's login does not open another specialist's workspace", async () => {
    const { db, calls } = specialistDb(ownLogin);
    const result = await saveWorkspaceChange(db, {
      slug: "negar",
      email: "sara@example.com",
      specialistId: OTHER_SP,
      change: { kind: "setWeekday", weekday: 5, windows: [] },
    });
    expect(result).toEqual({ ok: false, reason: "forbidden" });
    expect(calls).not.toContain("rpc:replace_weekday_hours");
  });

  it("with no readable login row the caller gets nothing", async () => {
    const { db } = specialistDb(null);
    const result = await saveWorkspaceChange(db, {
      slug: "negar",
      email: "sara@example.com",
      specialistId: SP,
      change: { kind: "setWeekday", weekday: 5, windows: [] },
    });
    expect(result).toEqual({ ok: false, reason: "forbidden" });
  });
});
