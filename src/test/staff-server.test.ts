import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { saveWorkspaceChange } from "@/lib/staff.server";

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
