import { describe, expect, it, vi } from "vitest";
import { findAccountByMobile } from "@/lib/account-lookup.server";
import { addLoginMobile, adminSetTemporaryPassword, temporaryPassword } from "@/lib/account.server";
import { saveMemberChange } from "@/lib/membership.server";
import { explainPhoneAuthError, fromAuthPhone, toAuthPhone } from "@/lib/phone-auth";
import { cleanMobile } from "@/lib/registration-rules";
import {
  buildWorkspaces,
  landingWorkspace,
  workspaceHome,
  workspaceOfPath,
  type StaffSalon,
} from "@/lib/workspaces";

describe("mobile numbers", () => {
  it("accepts every common way of writing an Iranian mobile and stores 09xxxxxxxxx", () => {
    for (const raw of [
      "09121234567",
      "۰۹۱۲۱۲۳۴۵۶۷",
      "٠٩١٢١٢٣٤٥٦٧",
      "+989121234567",
      "00989121234567",
      "989121234567",
      "9121234567",
      "0912 123-4567",
    ])
      expect(cleanMobile(raw), raw).toBe("09121234567");
  });
  it("refuses landlines, short numbers and other countries", () => {
    for (const raw of ["02188888888", "0912123456", "+15551234567", "", "abc"])
      expect(cleanMobile(raw), raw).toBeNull();
  });
  it("converts between the app form and Supabase Auth's E.164 form", () => {
    expect(toAuthPhone("09121234567")).toBe("+989121234567");
    expect(fromAuthPhone("989121234567")).toBe("09121234567");
    expect(fromAuthPhone("+989121234567")).toBe("09121234567");
    expect(fromAuthPhone("")).toBeNull();
    expect(fromAuthPhone(null)).toBeNull();
  });
  it("explains Supabase's reasons in Persian", () => {
    expect(explainPhoneAuthError("Invalid login credentials")).toContain("رمز عبور درست نیست");
    expect(explainPhoneAuthError("User already registered")).toContain("قبلاً حساب");
    expect(explainPhoneAuthError("Phone signups are disabled")).toContain("فعال نشده");
  });
});

const salon = (s: Partial<StaffSalon>): StaffSalon => ({
  name: "نگار",
  slug: "negar",
  city: "تبریز",
  salonStatus: "approved",
  role: "manager",
  memberRole: "owner",
  specialistId: null,
  ...s,
});

describe("workspaces", () => {
  it("lists each salon role, then customer, then admin", () => {
    const ws = buildWorkspaces(
      [
        salon({}),
        salon({ slug: "b", role: "specialist", memberRole: "specialist", specialistId: "sp" }),
      ],
      true,
    );
    expect(ws.map((w) => w.kind)).toEqual(["owner", "specialist", "customer", "admin"]);
  });
  it("lands directly in the only work place, else on the hub", () => {
    const one = buildWorkspaces(
      [salon({ role: "receptionist", memberRole: "receptionist" })],
      false,
    );
    expect(landingWorkspace(one, 0)?.kind).toBe("receptionist");
    expect(landingWorkspace(one, 1)).toBeNull(); // an invitation waits on the hub
    expect(landingWorkspace(buildWorkspaces([], false), 0)).toBeNull(); // customer only
    expect(landingWorkspace(buildWorkspaces([salon({})], true), 0)).toBeNull(); // owner + admin
  });
  it("opens each role on its own page", () => {
    const [owner, desk, spec, draft] = buildWorkspaces(
      [
        salon({}),
        salon({ slug: "d", role: "receptionist", memberRole: "receptionist" }),
        salon({ slug: "s", role: "specialist", memberRole: "specialist", specialistId: "sp1" }),
        salon({ slug: "x", salonStatus: "draft", memberRole: "manager" }),
      ],
      false,
    );
    expect(workspaceHome(owner!)).toEqual({
      to: "/panel/$slug/bookings",
      params: { slug: "negar" },
    });
    expect(workspaceHome(desk!)).toEqual({ to: "/panel/$slug/bookings", params: { slug: "d" } });
    expect(workspaceHome(spec!)).toEqual({
      to: "/panel/$slug/specialist/$specialistId",
      params: { slug: "s", specialistId: "sp1" },
    });
    expect(workspaceHome(draft!)).toEqual({ to: "/panel/$slug/onboarding", params: { slug: "x" } });
  });
  it("names the workspace of the current page", () => {
    const ws = buildWorkspaces(
      [salon({}), salon({ role: "specialist", memberRole: "specialist", specialistId: "sp1" })],
      true,
    );
    expect(workspaceOfPath(ws, "/panel/negar/specialist/sp1")?.kind).toBe("specialist");
    expect(workspaceOfPath(ws, "/panel/negar/hours")?.kind).toBe("owner");
    expect(workspaceOfPath(ws, "/admin/fields")?.kind).toBe("admin");
    expect(workspaceOfPath(ws, "/bookings")?.kind).toBe("customer");
  });
});

/** profiles lookups and writes, with what each call asked for. */
function fakeProfiles(rows: { user_id: string }[], opts: { existing?: boolean } = {}) {
  const calls: string[] = [];
  const db = {
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: (c: string, v: string) => (calls.push(`${table}.${c}=${v}`), q),
        limit: () => Promise.resolve({ data: rows, error: null }),
        maybeSingle: () =>
          Promise.resolve({ data: opts.existing ? { user_id: "me" } : null, error: null }),
        update: (v: object) => (calls.push(`${table}.update ${JSON.stringify(v)}`), q),
        insert: (v: object) => (
          calls.push(`${table}.insert ${JSON.stringify(v)}`),
          Promise.resolve({ error: null })
        ),
        then: (r: (x: { error: null }) => void) => r({ error: null }),
      };
      return q;
    },
    rpc: vi.fn(),
  };
  return { db, calls };
}

describe("account identity", () => {
  it("adds a sign-in mobile to an older account and saves it to the profile", async () => {
    const { db, calls } = fakeProfiles([], { existing: true });
    const admin = {
      updateUserById: vi.fn().mockResolvedValue({ error: null }),
      getUserById: vi.fn(),
    };
    const r = await addLoginMobile(db as never, admin, { id: "me", phone: null }, "09121234567");
    expect(r).toEqual({ ok: true });
    expect(admin.updateUserById).toHaveBeenCalledWith("me", {
      phone: "+989121234567",
      phone_confirm: true,
    });
    expect(calls).toContain('profiles.update {"phone":"09121234567"}');
  });
  it("never moves a number that signs in to another account, and never replaces a sign-in number", async () => {
    const { db } = fakeProfiles([]);
    const taken = {
      updateUserById: vi.fn().mockResolvedValue({
        error: {
          message: "Phone number already registered by another user",
          code: "phone_exists",
        },
      }),
      getUserById: vi.fn(),
    };
    expect(
      await addLoginMobile(db as never, taken, { id: "me", phone: null }, "09121234567"),
    ).toEqual({ ok: false, reason: "taken" });
    const admin = { updateUserById: vi.fn(), getUserById: vi.fn() };
    expect(
      await addLoginMobile(db as never, admin, { id: "me", phone: "09120000000" }, "09121234567"),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(admin.updateUserById).not.toHaveBeenCalled();
  });
  it("refuses a number another account signs in with before touching Auth", async () => {
    const { db } = fakeProfiles([]);
    const admin = { updateUserById: vi.fn(), getUserById: vi.fn() };
    const r = await addLoginMobile(
      db as never,
      admin,
      { id: "me", phone: null },
      "09121234567",
      async () => "someone-else",
    );
    expect(r).toEqual({ ok: false, reason: "taken" });
    expect(admin.updateUserById).not.toHaveBeenCalled();
  });
  it("finds an account only when Supabase Auth signs it in with that number", async () => {
    const { db } = fakeProfiles([{ user_id: "spoof" }, { user_id: "real" }]);
    const admin = {
      getUserById: vi.fn(async (id: string) => ({
        data: { user: { id, phone: id === "real" ? "989121234567" : "989129999999" } },
        error: null,
      })),
    };
    expect(await findAccountByMobile(db as never, admin, "09121234567")).toBe("real");
    expect(
      await findAccountByMobile(
        fakeProfiles([{ user_id: "spoof" }]).db as never,
        admin,
        "09121234567",
      ),
    ).toBeNull();
  });
  it("temporary passwords: admins only, 12 unambiguous characters", async () => {
    expect(temporaryPassword()).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{12}$/);
    const { db } = fakeProfiles([]);
    db.rpc.mockResolvedValue({ data: false, error: null });
    const admin = { updateUserById: vi.fn(), getUserById: vi.fn() };
    expect(
      await adminSetTemporaryPassword(db as never, db as never, admin, "x", "09121234567"),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(admin.updateUserById).not.toHaveBeenCalled();
  });
});

describe("inviting by mobile", () => {
  const salonDb = (allowed: boolean) => {
    const rpc = vi.fn(async (name: string) =>
      name === "can_manage_member_role"
        ? { data: allowed, error: null }
        : { data: "id", error: null },
    );
    const db = {
      from: () => {
        const q = {
          select: () => q,
          eq: () => q,
          maybeSingle: async () => ({ data: { id: "S", name: "n", slug: "negar" }, error: null }),
        };
        return q;
      },
      rpc,
    };
    return { db, rpc };
  };
  it("checks the caller's rights before looking the number up", async () => {
    const { db } = salonDb(false);
    const find = vi.fn();
    expect(
      await saveMemberChange(
        db as never,
        "negar",
        { kind: "invitePhone", phone: "09121234567", role: "receptionist" },
        find,
      ),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(find).not.toHaveBeenCalled();
  });
  it("tells the inviter when the number has no account yet", async () => {
    const { db } = salonDb(true);
    expect(
      await saveMemberChange(
        db as never,
        "negar",
        { kind: "invitePhone", phone: "09121234567", role: "receptionist" },
        async () => null,
      ),
    ).toEqual({ ok: false, reason: "no_account" });
  });
  it("invites the account by its id through invite_member_user", async () => {
    const { db, rpc } = salonDb(true);
    expect(
      await saveMemberChange(
        db as never,
        "negar",
        { kind: "invitePhone", phone: "09121234567", role: "receptionist" },
        async () => "U1",
      ),
    ).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("invite_member_user", {
      _salon: "S",
      _user: "U1",
      _role: "receptionist",
    });
  });
});
