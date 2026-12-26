import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import {
  actionsFor,
  asStatus,
  bookingProfileGaps,
  cleanMobile,
  filePath,
  nextStatus,
  ownerCanEdit,
} from "@/lib/registration-rules";
import {
  adminOverview,
  adminReview,
  loadAccount,
  registerSalon,
  saveOnboarding,
  saveProfile,
} from "@/lib/registration.server";
import { listMySalons } from "@/lib/staff.server";
import { routeTree } from "@/routeTree.gen";

const SALON = "a0000000-0000-0000-0000-000000000001";
const ME = { id: "e0000000-0000-0000-0000-000000000001", email: "me@example.com" };

/** Fake Supabase client: tables answer from `tables`, RPCs from `rpcs`; every write and RPC is recorded. */
function fakeDb(
  tables: Record<string, unknown>,
  rpcs: Record<string, { data?: unknown; error?: { code: string; message: string } }> = {},
) {
  const calls: { op: string; args?: unknown }[] = [];
  const chain = (table: string): unknown => {
    const result = { data: tables[table] ?? null, error: null };
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result);
          if (prop === "maybeSingle" || prop === "single")
            return () =>
              Promise.resolve({
                ...result,
                data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
              });
          return (args: unknown) => {
            if (["insert", "update", "delete", "upsert"].includes(prop))
              calls.push({ op: `${table}.${prop}`, args });
            return proxy;
          };
        },
      },
    );
    return proxy;
  };
  const db = {
    from: (table: string) => chain(table),
    rpc: (name: string, args?: unknown) => {
      calls.push({ op: `rpc:${name}`, args });
      const r = rpcs[name] ?? {};
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, calls };
}

describe("approval rules", () => {
  it("accepts known statuses and rejects unknown database values", () => {
    expect(asStatus("approved")).toBe("approved");
    expect(() => asStatus("unexpected")).toThrow("Unknown salon status: unexpected");
    expect(() => asStatus(null)).toThrow("Unknown salon status: null");
  });

  it("allow only the documented transitions", () => {
    expect(nextStatus("pending_review", "approve")).toBe("approved");
    expect(nextStatus("draft", "approve")).toBeNull();
    expect(nextStatus("approved", "approve")).toBeNull();
    expect(nextStatus("approved", "suspend")).toBe("suspended");
    expect(nextStatus("suspended", "reinstate")).toBe("approved");
    expect(actionsFor("pending_review")).toEqual(["approve", "reject", "request_completion"]);
    expect(actionsFor("draft")).toEqual([]);
  });

  it("let the owner edit only before review or after it was sent back", () => {
    expect(ownerCanEdit("draft")).toBe(true);
    expect(ownerCanEdit("needs_completion")).toBe(true);
    expect(ownerCanEdit("pending_review")).toBe(false);
    expect(ownerCanEdit("approved")).toBe(false);
  });
});

describe("what each person must give", () => {
  it("accept Iranian mobiles typed with Persian digits or +98", () => {
    expect(cleanMobile("۰۹۱۲ ۳۴۵ ۶۷۸۹")).toBe("09123456789");
    expect(cleanMobile("+989123456789")).toBe("09123456789");
    expect(cleanMobile("021-1234")).toBeNull();
  });

  it("block booking until the customer has a name and own mobile", () => {
    expect(bookingProfileGaps(null, false)).toEqual(["name", "phone"]);
    expect(
      bookingProfileGaps({ fullName: "سارا", phone: null, phoneVerified: false }, false),
    ).toEqual(["phone"]);
    const ready = { fullName: "سارا رضایی", phone: "09123456789", phoneVerified: false };
    expect(bookingProfileGaps(ready, false)).toEqual([]);
    expect(bookingProfileGaps(ready, true)).toEqual(["verify"]);
  });

  it("keep uploaded files inside the salon's own folder", () => {
    expect(filePath(SALON, "logo", "x/../../evil.PNG", 1)).toBe(`${SALON}/logo-1.png`);
  });
});

describe("registration server", () => {
  it("registers a salon through the database function only", async () => {
    const { db, calls } = fakeDb(
      {},
      { register_salon: { data: [{ salon_id: SALON, slug: "s-1" }] } },
    );
    const r = await registerSalon(db, { name: "سالن", city: "", ownerName: "", ownerMobile: "" });
    expect(r).toEqual({ ok: true, slug: "s-1" });
    expect(calls.map((c) => c.op)).toEqual(["rpc:register_salon"]);
  });

  it("never writes the salon status or the phone verification itself", async () => {
    const { db, calls } = fakeDb({ salons: [{ id: SALON }], profiles: [] });
    await saveOnboarding(db, "s-1", { fields: { city: "تبریز" }, values: {} });
    await saveProfile(db, ME.id, { fullName: "سارا رضایی", phone: "09123456789" });
    const written = JSON.stringify(calls.map((c) => c.args));
    expect(written).not.toContain("status");
    expect(written).not.toContain("phone_verified_at");
    expect(calls.map((c) => c.op)).toEqual(["rpc:save_salon_registration", "profiles.insert"]);
  });

  it("refuses files outside the salon folder before calling the database", async () => {
    const { db, calls } = fakeDb({ salons: [{ id: SALON }] });
    const r = await saveOnboarding(db, "s-1", {
      fields: {},
      values: { logo: { value: "", files: ["other-salon/logo.png"] } },
    });
    expect(r).toEqual({ ok: false, reason: "invalid" });
    expect(calls).toEqual([]);
  });

  it("reports the database refusing a non-admin review", async () => {
    const { db } = fakeDb(
      {},
      { review_salon: { error: { code: "42501", message: "not allowed" } } },
    );
    expect(await adminReview(db, { salonId: SALON, action: "approve", note: "" })).toEqual({
      ok: false,
      reason: "forbidden",
    });
  });

  it("gives a non-admin no overview", async () => {
    const { db, calls } = fakeDb({ salons: [] }, { is_platform_admin: { data: false } });
    expect(await adminOverview(db, { status: null, search: "" })).toBeNull();
    expect(calls.map((c) => c.op)).toEqual(["rpc:is_platform_admin"]);
  });

  it("shows only invitations addressed to me, not ones my salon sent", async () => {
    const { db } = fakeDb(
      {
        profiles: [],
        platform_settings: null,
        salon_members: [
          {
            id: "1",
            role: "specialist",
            email: ME.email,
            user_id: null,
            status: "invited",
            salons: { name: "A", city: "" },
          },
          {
            id: "2",
            role: "specialist",
            email: "x@example.com",
            user_id: null,
            status: "invited",
            salons: { name: "A", city: "" },
          },
        ],
      },
      { claim_my_memberships: { data: 0 }, is_platform_admin: { data: false } },
    );
    const account = await loadAccount(db, ME);
    expect(account.invitations.map((i) => i.id)).toEqual(["1"]);
    expect(account.isAdmin).toBe(false);
  });

  it("does not hide a database error as a missing migration", async () => {
    const { db } = fakeDb(
      {},
      { claim_my_memberships: { error: { code: "42883", message: "missing" } } },
    );
    await expect(loadAccount(db, ME)).rejects.toThrow();
  });
});

describe("my salons", () => {
  const salons = { name: "A", slug: "a", city: "", status: "draft" };
  it("lists active memberships only, matched on my user id once linked", async () => {
    const { db } = fakeDb({
      salon_members: [
        { role: "owner", email: ME.email, user_id: ME.id, status: "active", salons },
        {
          role: "manager",
          email: "other@example.com",
          user_id: "someone-else",
          status: "active",
          salons,
        },
        {
          role: "specialist",
          email: ME.email,
          user_id: null,
          status: "invited",
          specialist_id: "sp",
          salons,
        },
      ],
    });
    expect(await listMySalons(db, ME.email, ME.id)).toEqual([
      {
        name: "A",
        slug: "a",
        city: "",
        salonStatus: "draft",
        role: "manager",
        memberRole: "owner",
        specialistId: null,
      },
    ]);
  });
});

describe("registration routes", () => {
  it("match registration, onboarding and the central admin pages", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const id = (path: string) => router.matchRoutes(path).at(-1)?.routeId;
    expect(id("/panel/register")).toBe("/_authenticated/panel/register");
    expect(id("/panel/negar/onboarding")).toBe("/_authenticated/panel/$slug_/onboarding");
    expect(id("/admin")).toBe("/_authenticated/admin/");
    expect(id(`/admin/salons/${SALON}`)).toBe("/_authenticated/admin/salons/$salonId");
  });
});
