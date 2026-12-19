import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  createField,
  fieldRefusal,
  loadAdminFields,
  reorderFields,
  updateField,
} from "@/lib/registration-fields.server";
import { saveOnboarding } from "@/lib/registration.server";

const SALON = "a0000000-0000-0000-0000-000000000001";
const rpcDb = (result: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null });
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
};

describe("admin field server functions go through the 0012 database functions only", () => {
  it("creates with every flag and the reason", async () => {
    const { db, rpc } = rpcDb({ data: "instagram" });
    const r = await createField(db, {
      key: "instagram",
      label: "اینستاگرام",
      kind: "text",
      stage: "profile",
      requiredToSubmit: false,
      requiredToActivate: true,
      needsAdminReview: false,
      isPrivate: false,
      reason: "درخواست مالکان",
    });
    expect(r).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("admin_create_registration_field", {
      _key: "instagram",
      _label: "اینستاگرام",
      _kind: "text",
      _stage: "profile",
      _required_to_submit: false,
      _required_to_activate: true,
      _needs_admin_review: false,
      _is_private: false,
      _reason: "درخواست مالکان",
    });
  });

  it("updates and reorders with the reason", async () => {
    const a = rpcDb({});
    await updateField(a.db, { key: "logo", changes: { is_active: false }, reason: "لازم نیست" });
    expect(a.rpc).toHaveBeenCalledWith("admin_update_registration_field", {
      _key: "logo",
      _changes: { is_active: false },
      _reason: "لازم نیست",
    });
    const b = rpcDb({});
    await reorderFields(b.db, { keys: ["city", "name"], reason: "ترتیب بهتر" });
    expect(b.rpc).toHaveBeenCalledWith("admin_reorder_registration_fields", {
      _keys: ["city", "name"],
      _reason: "ترتیب بهتر",
    });
  });

  it("explains the database's refusals", () => {
    expect(fieldRefusal({ code: "42501", message: "not allowed" })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(fieldRefusal({ code: "23514", message: "x", hint: "limit" }).reason).toBe("limit");
    expect(fieldRefusal({ code: "23514", message: "x", hint: "locked" }).reason).toBe("locked");
    expect(fieldRefusal({ code: "22023", message: "a reason is required" }).reason).toBe("invalid");
    expect(fieldRefusal({ code: "23505", message: "duplicate" }).reason).toBe("taken");
  });

  it("returns null for a non-admin and 'not ready' before 0012 is applied", async () => {
    expect(await loadAdminFields(rpcDb({ error: { code: "42501", message: "" } }).db)).toBeNull();
    expect(await loadAdminFields(rpcDb({ error: { code: "PGRST202", message: "" } }).db)).toEqual({
      ready: false,
    });
  });
});

/** A fake client: salons and registration fields readable, every RPC recorded. */
function onboardingDb(fields: { key: string; kind: string }[]) {
  const calls: { name: string; args: unknown }[] = [];
  const table = (rows: unknown[], single: boolean) => {
    const result = { data: single ? (rows[0] ?? null) : rows, error: null };
    const p: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_x, prop: string) =>
          prop === "then"
            ? (res: (v: unknown) => void) => res(result)
            : prop === "maybeSingle"
              ? () => Promise.resolve(result)
              : () => p,
      },
    );
    return p;
  };
  const db = {
    from: (t: string) => (t === "salons" ? table([{ id: SALON }], true) : table(fields, false)),
    rpc: (name: string, args: unknown) => {
      calls.push({ name, args });
      return Promise.resolve({ data: null, error: null });
    },
  } as unknown as SupabaseClient<Database>;
  return { db, calls };
}

describe("owner's form: kind rules on the server before the database", () => {
  const fields = [
    { key: "whatsapp", kind: "phone" },
    { key: "contact_email", kind: "email" },
    { key: "logo", kind: "image" },
  ];

  it("stores Persian-digit phone values with Latin digits, and the salon phone too", async () => {
    const { db, calls } = onboardingDb(fields);
    const r = await saveOnboarding(db, "s-1", {
      fields: { phone: "۰۲۱-۸۸۸۸ ۷۷۷۷" },
      values: {
        whatsapp: { value: "+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹", files: [] },
        contact_email: { value: " a@b.ir ", files: [] },
      },
    });
    expect(r).toEqual({ ok: true });
    expect(calls).toEqual([
      {
        name: "save_salon_registration",
        args: {
          _salon: SALON,
          _fields: { phone: "02188887777" },
          _values: {
            whatsapp: { value: "09123456789", files: [] },
            contact_email: { value: "a@b.ir", files: [] },
          },
        },
      },
    ]);
  });

  it("refuses a bad phone, text in a file field or an unknown field without calling the database", async () => {
    for (const values of [
      { whatsapp: { value: "۰۹۱۲", files: [] } },
      { logo: { value: "x", files: [] } },
      { not_a_field: { value: "x", files: [] } },
    ]) {
      const { db, calls } = onboardingDb(fields);
      expect(await saveOnboarding(db, "s-1", { fields: {}, values })).toEqual({
        ok: false,
        reason: "invalid",
      });
      expect(calls).toEqual([]);
    }
  });
});
