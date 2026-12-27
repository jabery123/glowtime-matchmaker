import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import {
  canChangeRole,
  canManageRole,
  isLastOwner,
  memberChange,
  memberRefusal,
  type MemberRow,
} from "@/lib/membership-rules";
import { loadMembers, saveMemberChange } from "@/lib/membership.server";
import { saveStaffChange } from "@/lib/staff.server";
import { routeTree } from "@/routeTree.gen";

const SALON = "a0000000-0000-0000-0000-000000000001";
const MEMBER = "f0000000-0000-0000-0000-000000000001";
const SP = "d0000000-0000-0000-0000-000000000001";

type PgError = { code?: string; message: string } | null;

/**
 * A stand-in for the Supabase client: `rows[table]` answers selects (maybeSingle → first row),
 * `rpcs[name]` answers functions, and every write and RPC is recorded with its arguments.
 */
function fakeDb(opts: {
  rows?: Record<string, unknown[]>;
  rpcs?: Record<string, { data?: unknown; error?: PgError }>;
}) {
  const calls: { name: string; args?: unknown }[] = [];
  const chain = (table: string): unknown => {
    const rows =
      opts.rows?.[table] ?? (table === "salons" ? [{ id: SALON, name: "N", slug: "negar" }] : []);
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === "then")
            return (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
          if (prop === "maybeSingle" || prop === "single")
            return () => Promise.resolve({ data: rows[0] ?? null, error: null });
          if (["insert", "update", "delete", "upsert"].includes(prop))
            return (args: unknown) => {
              calls.push({ name: `${table}.${prop}`, args });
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
    rpc: (name: string, args?: unknown) => {
      calls.push({ name: `rpc:${name}`, args });
      if (name === "is_salon_manager" && !opts.rpcs?.[name])
        return Promise.resolve({ data: true, error: null });
      const r = opts.rpcs?.[name] ?? {};
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, calls };
}

const names = (calls: { name: string }[]) => calls.map((c) => c.name);

describe("membership rules mirror the database", () => {
  it("owner and admin manage every role; a manager only specialists and receptionists", () => {
    for (const r of ["owner", "manager", "receptionist", "specialist"] as const) {
      expect(canManageRole("owner", false, r)).toBe(true);
      expect(canManageRole(null, true, r)).toBe(true);
    }
    expect(canManageRole("manager", false, "specialist")).toBe(true);
    expect(canManageRole("manager", false, "receptionist")).toBe(true);
    expect(canManageRole("manager", false, "manager")).toBe(false);
    expect(canManageRole("manager", false, "owner")).toBe(false);
    expect(canManageRole("receptionist", false, "receptionist")).toBe(false);
    expect(canManageRole("specialist", false, "specialist")).toBe(false);
    expect(canManageRole(null, false, "receptionist")).toBe(false);
  });

  it("only the owner changes roles, never a specialist login's", () => {
    expect(canChangeRole("owner", false, "manager")).toBe(true);
    expect(canChangeRole("owner", false, "specialist")).toBe(false);
    expect(canChangeRole("manager", false, "receptionist")).toBe(false);
    expect(canChangeRole(null, true, "owner")).toBe(true);
  });

  it("knows the last active owner", () => {
    const m = (
      id: string,
      role: MemberRow["role"],
      status: MemberRow["status"] = "active",
    ): MemberRow => ({
      id,
      role,
      status,
      phone: "09120000000",
      fullName: "",
      specialistName: null,
      isMe: false,
    });
    expect(isLastOwner([m("a", "owner"), m("b", "manager")], "a")).toBe(true);
    expect(isLastOwner([m("a", "owner"), m("b", "owner")], "a")).toBe(false);
    expect(isLastOwner([m("a", "owner"), m("b", "owner", "removed")], "a")).toBe(true);
    expect(isLastOwner([m("a", "owner"), m("b", "manager")], "b")).toBe(false);
  });

  it("the request schema takes mobiles only and refuses owners, specialists and email", () => {
    expect(
      memberChange.safeParse({ kind: "invitePhone", phone: "۰۹۱۲ ۱۲۳ ۴۵۶۷", role: "receptionist" }),
    ).toMatchObject({ success: true, data: { phone: "09121234567" } });
    for (const role of ["owner", "specialist"])
      expect(
        memberChange.safeParse({ kind: "invitePhone", phone: "09121234567", role }).success,
      ).toBe(false);
    expect(
      memberChange.safeParse({ kind: "invitePhone", phone: "02188888888", role: "manager" })
        .success,
    ).toBe(false);
    expect(
      memberChange.safeParse({ kind: "invite", email: "a@x.io", role: "manager" }).success,
    ).toBe(false);
    expect(
      memberChange.safeParse({ kind: "setRole", memberId: MEMBER, role: "specialist" }).success,
    ).toBe(false);
    expect(memberChange.safeParse({ kind: "remove", memberId: "x", note: "" }).success).toBe(false);
  });

  it("maps database refusals to Persian-ready reasons", () => {
    expect(
      memberRefusal({ code: "23514", message: "the last owner cannot be removed or demoted" }),
    ).toEqual({
      ok: false,
      reason: "last_owner",
    });
    expect(memberRefusal({ code: "42501", message: "not allowed" })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(memberRefusal({ code: "23505", message: "already invited or a member" })).toEqual({
      ok: false,
      reason: "taken",
    });
    expect(memberRefusal({ code: "22023", message: "x" })).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});

describe("people screen server", () => {
  it("invites by mobile through invite_member_phone with the salon's id", async () => {
    const { db, calls } = fakeDb({});
    const r = await saveMemberChange(db, "negar", {
      kind: "invitePhone",
      phone: "09121234567",
      role: "receptionist",
    });
    expect(r).toEqual({ ok: true });
    expect(calls).toContainEqual({
      name: "rpc:invite_member_phone",
      args: {
        _salon: SALON,
        _phone: "09121234567",
        _role: "receptionist",
      },
    });
    expect(names(calls).some((n) => n.startsWith("salon_members."))).toBe(false);
  });

  it("invites a manager through the same path (the onboarding screen uses it too)", async () => {
    const { db, calls } = fakeDb({});
    const r = await saveMemberChange(db, "negar", {
      kind: "invitePhone",
      phone: "09121234568",
      role: "manager",
    });
    expect(r).toEqual({ ok: true });
    expect(calls).toContainEqual({
      name: "rpc:invite_member_phone",
      args: { _salon: SALON, _phone: "09121234568", _role: "manager" },
    });
  });

  it("a manager inviting another manager is refused by the database and shown as forbidden", async () => {
    const { db } = fakeDb({
      rpcs: { invite_member_phone: { error: { code: "42501", message: "not allowed" } } },
    });
    expect(
      await saveMemberChange(db, "negar", {
        kind: "invitePhone",
        phone: "09121234568",
        role: "manager",
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });

  it("the people-screen change does not accept a specialist invitation", () => {
    expect(
      memberChange.safeParse({ kind: "invitePhone", phone: "09121234567", role: "specialist" })
        .success,
    ).toBe(false);
  });

  it("refuses a member of another salon before calling the database function", async () => {
    const { db, calls } = fakeDb({ rows: { salon_members: [] } });
    const r = await saveMemberChange(db, "negar", { kind: "remove", memberId: MEMBER, note: "" });
    expect(r).toEqual({ ok: false, reason: "forbidden" });
    expect(names(calls)).not.toContain("rpc:remove_member");
  });

  it("cancels, changes roles and removes through their functions", async () => {
    const { db, calls } = fakeDb({ rows: { salon_members: [{ id: MEMBER }] } });
    await saveMemberChange(db, "negar", { kind: "cancel", memberId: MEMBER });
    await saveMemberChange(db, "negar", { kind: "setRole", memberId: MEMBER, role: "manager" });
    await saveMemberChange(db, "negar", { kind: "remove", memberId: MEMBER, note: "پایان همکاری" });
    expect(calls).toContainEqual({ name: "rpc:cancel_invitation", args: { _member: MEMBER } });
    expect(calls).toContainEqual({
      name: "rpc:set_member_role",
      args: { _member: MEMBER, _role: "manager" },
    });
    expect(calls).toContainEqual({
      name: "rpc:remove_member",
      args: { _member: MEMBER, _note: "پایان همکاری" },
    });
  });

  it("passes on the last-owner refusal", async () => {
    const { db } = fakeDb({
      rows: { salon_members: [{ id: MEMBER }] },
      rpcs: {
        set_member_role: {
          error: { code: "23514", message: "the last owner cannot be removed or demoted" },
        },
      },
    });
    expect(
      await saveMemberChange(db, "negar", { kind: "setRole", memberId: MEMBER, role: "manager" }),
    ).toEqual({
      ok: false,
      reason: "last_owner",
    });
  });

  it("a receptionist or specialist gets no member list", async () => {
    for (const role of ["receptionist", "specialist", null]) {
      const { db, calls } = fakeDb({
        rpcs: { my_salon_role: { data: role }, is_platform_admin: { data: false } },
      });
      expect(await loadMembers(db, "negar")).toBeNull();
      expect(names(calls)).not.toContain("rpc:salon_member_list");
    }
  });

  it("a manager gets the list and the history", async () => {
    const { db } = fakeDb({
      rpcs: {
        my_salon_role: { data: "manager" },
        is_platform_admin: { data: false },
        salon_member_list: {
          data: [
            {
              id: MEMBER,
              role: "owner",
              status: "active",
              email: "o@x.io",
              full_name: "مالک",
              specialist_name: null,
              is_me: false,
            },
          ],
        },
        salon_member_history: {
          data: [
            {
              id: "h1",
              action: "role_changed",
              created_at: "2026-12-18T10:00:00Z",
              actor: "مالک",
              target: "منشی",
              old_role: "receptionist",
              new_role: "manager",
              note: "",
            },
          ],
        },
      },
    });
    const data = await loadMembers(db, "negar");
    expect(data?.myRole).toBe("manager");
    expect(data?.members[0]).toMatchObject({ role: "owner", fullName: "مالک" });
    expect(data?.history[0]).toMatchObject({
      action: "role_changed",
      oldRole: "receptionist",
      newRole: "manager",
    });
  });
});

describe("staff page uses the membership functions (no direct writes)", () => {
  const perms = { services: false, define: false, schedule: true, timeOff: true };
  it("grants a login by invitation with its permissions", async () => {
    const { db, calls } = fakeDb({});
    const r = await saveStaffChange(db, "negar", {
      kind: "grantPhone",
      specialistId: SP,
      phone: "09121234569",
      permissions: perms,
    });
    expect(r).toEqual({ ok: true });
    expect(calls).toContainEqual({
      name: "rpc:invite_member_phone",
      args: {
        _salon: SALON,
        _phone: "09121234569",
        _role: "specialist",
        _specialist: SP,
        _permissions: { services: false, define: false, schedule: true, time_off: true },
      },
    });
    expect(names(calls)).not.toContain("salon_members.insert");
  });

  it("changes permissions through set_member_permissions", async () => {
    const { db, calls } = fakeDb({});
    await saveStaffChange(db, "negar", {
      kind: "permissions",
      memberId: MEMBER,
      permissions: perms,
    });
    expect(names(calls)).toContain("rpc:set_member_permissions");
    expect(names(calls)).not.toContain("salon_members.update");
  });

  it("revokes an invitation by cancelling it and an accepted login by removing it", async () => {
    const invited = fakeDb({ rows: { salon_members: [{ id: MEMBER, status: "invited" }] } });
    await saveStaffChange(invited.db, "negar", { kind: "revoke", memberId: MEMBER });
    expect(names(invited.calls)).toContain("rpc:cancel_invitation");
    const active = fakeDb({ rows: { salon_members: [{ id: MEMBER, status: "active" }] } });
    await saveStaffChange(active.db, "negar", { kind: "revoke", memberId: MEMBER });
    expect(names(active.calls)).toContain("rpc:remove_member");
    expect(names(active.calls)).not.toContain("salon_members.delete");
  });

  it("a duplicate login is reported as taken", async () => {
    const { db } = fakeDb({
      rpcs: {
        invite_member_phone: {
          error: { code: "23505", message: "this specialist already has a login" },
        },
      },
    });
    expect(
      await saveStaffChange(db, "negar", {
        kind: "grantPhone",
        specialistId: SP,
        phone: "09121234569",
        permissions: perms,
      }),
    ).toEqual({ ok: false, reason: "taken" });
  });
});

describe("routes", () => {
  it("the people page has its own route", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/panel/negar/members").at(-1)?.routeId).toBe(
      "/_authenticated/panel/$slug_/members",
    );
  });
});
