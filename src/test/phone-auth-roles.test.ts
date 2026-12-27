import { describe, expect, it, vi } from "vitest";
import {
  adminSignIn,
  guardKey,
  maskMobile,
  sendLinkCode,
  sendRecoveryCode,
  sendSignUpCode,
  verifyCode,
  verifyLinkCode,
  sessionIdOf,
  type AuthApi,
  type OtpGuard,
} from "@/lib/account.server";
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

/** Supabase Auth stand-in: records calls and answers from a queue (default 200 {}). */
function fakeAuth(...answers: { status: number; body: Record<string, unknown> }[]) {
  const calls: {
    method: string;
    path: string;
    body: Record<string, unknown>;
    token?: string | undefined;
  }[] = [];
  const auth: AuthApi = {
    call: async (method, path, body, token) => {
      calls.push({ method, path, body: body as Record<string, unknown>, token });
      return answers.shift() ?? { status: 200, body: {} };
    },
  };
  return { auth, calls };
}

/** The 0019 guard rules in memory: one attempt taken before each check, the fifth locks. */
function fakeGuard(opts: { wait?: number; lockedFor?: number } = {}) {
  const failures = new Map<string, number>();
  const sent: string[] = [];
  const guard: OtpGuard = {
    send: async (key) => {
      if (opts.wait) return opts.wait;
      sent.push(key);
      return 0;
    },
    begin: async (key) => {
      if (opts.lockedFor) return { lockedSeconds: opts.lockedFor, attempt: 5 };
      const n = (failures.get(key) ?? 0) + 1;
      if (n > 5) return { lockedSeconds: 900, attempt: 5 };
      failures.set(key, n);
      return { lockedSeconds: 0, attempt: n };
    },
    success: async (key) => {
      failures.set(key, 0);
    },
  };
  return { guard, sent, failures };
}

const SECRET = "test-secret-0123456789abcdef0123456789";
const K = guardKey(SECRET, "otp", "09121234567");
// An access token whose payload carries session_id, as Supabase Auth issues it.
const SESSION = {
  access_token: `h.${Buffer.from(JSON.stringify({ session_id: "11111111-1111-4111-8111-111111111111" })).toString("base64url")}.sig`,
  refresh_token: "r",
};

describe("sign-up with a mobile code", () => {
  it("creates the account through Supabase Auth with the number in E.164 and sends a code", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: { id: "u", phone_confirmed_at: null } });
    const { guard, sent } = fakeGuard();
    const r = await sendSignUpCode(auth, guard, K, {
      phone: "09121234567",
      password: "Strong-pass-1",
      fullName: "",
    });
    expect(r).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/signup",
      body: { phone: "+989121234567", password: "Strong-pass-1" },
    });
    expect(sent).toEqual([K]);
  });

  it("refuses a number that already has a verified account, in either way Auth reports it", async () => {
    const { guard } = fakeGuard();
    for (const answer of [
      { status: 422, body: { error_code: "user_already_exists", msg: "User already registered" } },
      { status: 200, body: { id: "u", phone_confirmed_at: "2026-12-28T00:00:00Z" } },
    ])
      expect(
        await sendSignUpCode(fakeAuth(answer).auth, guard, K, {
          phone: "09121234567",
          password: "Strong-pass-1",
          fullName: "",
        }),
      ).toEqual({ ok: false, reason: "taken" });
  });

  it("a verified number is refused before any code is sent or counted", async () => {
    const { auth, calls } = fakeAuth();
    const { guard, sent } = fakeGuard();
    const r = await sendSignUpCode(
      auth,
      guard,
      K,
      { phone: "09121234567", password: "Strong-pass-1", fullName: "" },
      async () => "owner-id",
    );
    expect(r).toEqual({ ok: false, reason: "taken" });
    expect(calls).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("does not call Supabase Auth while the number must wait", async () => {
    const { auth, calls } = fakeAuth();
    const r = await sendSignUpCode(auth, fakeGuard({ wait: 42 }).guard, K, {
      phone: "09121234567",
      password: "Strong-pass-1",
      fullName: "",
    });
    expect(r).toEqual({ ok: false, reason: "wait", seconds: 42 });
    expect(calls).toHaveLength(0);
  });

  it("a correct code gives a session and clears the failures", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    const { guard, failures } = fakeGuard();
    const r = await verifyCode(auth, guard, K, {
      phone: "09121234567",
      code: "123456",
    });
    expect(r).toEqual({ ok: true, session: SESSION });
    expect(calls[0]).toMatchObject({
      path: "/verify",
      body: { type: "sms", phone: "+989121234567", token: "123456" },
    });
    expect(failures.get(K)).toBe(0);
  });

  it("runs a server provenance callback only after a successful OTP", async () => {
    const callback = vi.fn(async () => {});
    const result = await verifyCode(
      fakeAuth({ status: 200, body: SESSION }).auth,
      fakeGuard().guard,
      K,
      { phone: "09121234567", code: "123456" },
      callback,
    );
    expect(result.ok).toBe(true);
    expect(callback).toHaveBeenCalledWith(SESSION);
    const failed = vi.fn(async () => {});
    await verifyCode(
      fakeAuth({ status: 403, body: { error_code: "otp_expired" } }).auth,
      fakeGuard().guard,
      K,
      { phone: "09121234567", code: "000000" },
      failed,
    );
    expect(failed).not.toHaveBeenCalled();
  });

  it("a wrong or expired code counts down, the fifth locks the number", async () => {
    const { guard } = fakeGuard();
    const wrong = { status: 403, body: { error_code: "otp_expired" } };
    const answers = [];
    for (let i = 0; i < 5; i++)
      answers.push(
        await verifyCode(fakeAuth(wrong).auth, guard, K, {
          phone: "09121234567",
          code: "000000",
        }),
      );
    expect(answers[0]).toEqual({ ok: false, reason: "wrong_code", left: 4 });
    expect(answers[4]).toEqual({ ok: false, reason: "locked", seconds: 900 });
  });

  it("a locked number is not checked at all", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    const r = await verifyCode(auth, fakeGuard({ lockedFor: 600 }).guard, K, {
      phone: "09121234567",
      code: "123456",
    });
    expect(r).toEqual({ ok: false, reason: "locked", seconds: 600 });
    expect(calls).toHaveLength(0);
  });
});

describe("password recovery by mobile", () => {
  it("asks Auth for a code without ever creating an account, and answers the same either way", async () => {
    const { auth, calls } = fakeAuth({ status: 400, body: { error_code: "otp_disabled" } });
    expect(await sendRecoveryCode(auth, fakeGuard().guard, K, "09121234567")).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      path: "/otp",
      body: { phone: "+989121234567", create_user: false },
    });
  });
});

describe("older accounts move to a verified mobile", () => {
  const me = { id: "legacy", token: "user.jwt.token", hasMobile: false, legacy: true };
  it("asks Auth to put the number on the same account, with the user's own token", async () => {
    const { auth, calls } = fakeAuth();
    const audit = vi.fn();
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
      K,
      me,
      "09121234567",
      async () => null,
      audit,
    );
    expect(r).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      method: "PUT",
      path: "/user",
      body: { phone: "+989121234567" },
      token: "user.jwt.token",
    });
  });

  it("never takes a number verified on another account, and records the attempt", async () => {
    const { auth, calls } = fakeAuth();
    const audit = vi.fn();
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
      K,
      me,
      "09121234567",
      async () => "someone-else",
      audit,
    );
    expect(r).toEqual({ ok: false, reason: "taken" });
    expect(calls).toHaveLength(0);
    expect(audit).toHaveBeenCalledWith("mobile_link_conflict", {
      user: "legacy",
      mobile: "0912***67",
      owner: "someone-else",
    });
  });

  it("Auth refusing the number (taken meanwhile) is also a conflict", async () => {
    const { auth } = fakeAuth({ status: 422, body: { error_code: "phone_exists" } });
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
      K,
      me,
      "09121234567",
      async () => null,
      vi.fn(),
    );
    expect(r).toEqual({ ok: false, reason: "taken" });
  });

  it("a non-legacy account cannot use the legacy mobile-link flow", async () => {
    const { auth, calls } = fakeAuth();
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
      K,
      { ...me, hasMobile: true, legacy: false },
      "09121234567",
      async () => null,
      vi.fn(),
    );
    expect(r).toEqual({ ok: false, reason: "has_mobile" });
    expect(calls).toHaveLength(0);
  });

  it("an account that is not an older one (e.g. a new OAuth account) cannot move a number in", async () => {
    const { auth, calls } = fakeAuth();
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
      K,
      { ...me, legacy: false },
      "09121234567",
      async () => null,
      vi.fn(),
    );
    expect(r).toEqual({ ok: false, reason: "not_legacy" });
    expect(calls).toHaveLength(0);
  });

  it("the code is checked as a phone change, email / OAuth sign-in retired, the move audited", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    const audit = vi.fn();
    const retire = vi.fn(async () => true);
    const r = await verifyLinkCode(
      auth,
      fakeGuard().guard,
      K,
      { id: "legacy" },
      { phone: "09121234567", code: "654321" },
      audit,
      retire,
    );
    expect(r).toEqual({ ok: true, session: SESSION });
    expect(calls[0]!.body).toMatchObject({ type: "phone_change", token: "654321" });
    expect(retire).toHaveBeenCalledWith("legacy", "11111111-1111-4111-8111-111111111111");
    expect(audit).toHaveBeenCalledWith("mobile_linked", { user: "legacy", mobile: "0912***67" });
  });

  it("does not report a move complete when database retirement returns false", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    await expect(
      verifyLinkCode(
        auth,
        fakeGuard().guard,
        K,
        { id: "legacy" },
        { phone: "09121234567", code: "654321" },
        vi.fn(),
        vi.fn(async () => false),
      ),
    ).rejects.toThrow(/retirement was not completed/i);
    expect(calls[1]).toMatchObject({ path: "/logout?scope=local", token: SESSION.access_token });
  });

  it("refuses a success response with a missing or malformed session id", async () => {
    for (const payload of [{ sub: "legacy" }, { session_id: "not-a-uuid" }]) {
      const { auth, calls } = fakeAuth({
        status: 200,
        body: {
          access_token: `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.sig`,
          refresh_token: "r",
        },
      });
      await expect(
        verifyLinkCode(
          auth,
          fakeGuard().guard,
          K,
          { id: "legacy" },
          { phone: "09121234567", code: "654321" },
          vi.fn(),
          vi.fn(async () => true),
        ),
      ).rejects.toThrow(/preserve the new Supabase session/i);
      expect(calls[1]).toMatchObject({ path: "/logout?scope=local" });
    }
  });

  it("sessionIdOf accepts only a UUID claim", () => {
    expect(sessionIdOf(SESSION.access_token)).toBe("11111111-1111-4111-8111-111111111111");
    expect(() => sessionIdOf("not-a-jwt")).toThrow(/preserve the new Supabase session/i);
  });

  it("a wrong code retires nothing", async () => {
    const retire = vi.fn();
    const r = await verifyLinkCode(
      fakeAuth({ status: 403, body: { error_code: "otp_expired" } }).auth,
      fakeGuard().guard,
      K,
      { id: "legacy" },
      { phone: "09121234567", code: "000000" },
      vi.fn(),
      retire,
    );
    expect(r.ok).toBe(false);
    expect(retire).not.toHaveBeenCalled();
  });
});

describe("OTP guard key", () => {
  it("is an HMAC under the server secret, one per number for every purpose", () => {
    expect(K).toMatch(/^[0-9a-f]{64}$/);
    expect(K).not.toContain("9121234567");
    expect(guardKey(SECRET, "otp", "09121234567")).toBe(K); // sign-up = recovery = move: one quota
    expect(guardKey(SECRET, "admin", "09121234567")).not.toBe(K);
    expect(guardKey(`${SECRET}x`, "otp", "09121234567")).not.toBe(K);
    expect(maskMobile("09121234567")).toBe("0912***67");
  });

  it("fails closed without a secret (no plain hash fallback)", () => {
    expect(() => guardKey(undefined, "otp", "09121234567")).toThrow(/OTP_GUARD_SECRET/);
    expect(() => guardKey("short", "otp", "09121234567")).toThrow(/OTP_GUARD_SECRET/);
  });

  it("sign-up, recovery and a resend share one quota per number", async () => {
    let sentAt = 0;
    const shared: OtpGuard = {
      send: async () => (sentAt++ === 0 ? 0 : 60),
      begin: async () => ({ lockedSeconds: 0, attempt: 1 }),
      success: async () => {},
    };
    const first = await sendSignUpCode(fakeAuth().auth, shared, K, {
      phone: "09121234567",
      password: "Strong-pass-1",
      fullName: "",
    });
    const second = await sendRecoveryCode(fakeAuth().auth, shared, K, "09121234567");
    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: false, reason: "wait", seconds: 60 });
  });

  it("parallel wrong codes share the five attempts", async () => {
    const { guard } = fakeGuard();
    const wrong = () => fakeAuth({ status: 403, body: { error_code: "otp_expired" } }).auth;
    const all = await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyCode(wrong(), guard, K, { phone: "09121234567", code: "000000" }),
      ),
    );
    expect(all.filter((r) => !r.ok && r.reason === "wrong_code")).toHaveLength(4);
    expect(all.filter((r) => !r.ok && r.reason === "locked")).toHaveLength(4);
  });
});

describe("central admin sign-in on the server", () => {
  const deps = (admin: boolean) => ({
    isAdmin: vi.fn(async () => admin),
    accountFor: vi.fn(async () => "user-1"),
    audit: vi.fn(async () => {}),
  });
  const AK = guardKey(SECRET, "admin", "09121234567");
  it("records a wrong password without the number or the password", async () => {
    const d = deps(true);
    const r = await adminSignIn(
      fakeAuth({ status: 400, body: { error_code: "invalid_credentials" } }).auth,
      fakeGuard().guard,
      AK,
      { phone: "09121234567", password: "Secret-pass-9" },
      d,
    );
    expect(r).toEqual({ ok: false, reason: "invalid" });
    expect(d.audit).toHaveBeenCalledWith("user-1", "admin_sign_in_failed", {
      mobile: "0912***67",
      reason: "invalid_credentials",
      attempt: 1,
    });
    expect(JSON.stringify(d.audit.mock.calls)).not.toMatch(/09121234567|Secret-pass-9/);
  });

  it("a right password without the admin right is refused, audited and signed out", async () => {
    const d = deps(false);
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    const r = await adminSignIn(
      auth,
      fakeGuard().guard,
      AK,
      {
        phone: "09121234567",
        password: "Secret-pass-9",
      },
      d,
    );
    expect(r).toEqual({ ok: false, reason: "not_admin" });
    expect(calls[1]).toMatchObject({ path: "/logout?scope=local", token: SESSION.access_token });
    expect(d.audit).toHaveBeenCalledWith("user-1", "admin_sign_in_refused", {
      mobile: "0912***67",
    });
  });

  it("an admin gets the session and the sign-in is audited", async () => {
    const d = deps(true);
    const r = await adminSignIn(
      fakeAuth({ status: 200, body: SESSION }).auth,
      fakeGuard().guard,
      AK,
      { phone: "09121234567", password: "Secret-pass-9" },
      d,
    );
    expect(r).toEqual({ ok: true, session: SESSION });
    expect(d.audit).toHaveBeenCalledWith("user-1", "admin_sign_in", { mobile: "0912***67" });
  });

  it("five failures lock the number and the lock is audited", async () => {
    const d = deps(true);
    const { guard } = fakeGuard();
    const bad = () => fakeAuth({ status: 400, body: { error_code: "invalid_credentials" } }).auth;
    for (let i = 0; i < 5; i++)
      await adminSignIn(bad(), guard, AK, { phone: "09121234567", password: "x" }, d);
    const r = await adminSignIn(bad(), guard, AK, { phone: "09121234567", password: "x" }, d);
    expect(r).toEqual({ ok: false, reason: "locked", seconds: 900 });
    expect(d.audit).toHaveBeenLastCalledWith("user-1", "admin_sign_in_locked", {
      mobile: "0912***67",
    });
  });
});
