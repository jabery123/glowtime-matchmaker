import { describe, expect, it, vi } from "vitest";
import {
  guardKey,
  maskMobile,
  sendLinkCode,
  sendRecoveryCode,
  sendSignUpCode,
  verifyCode,
  verifyLinkCode,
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

/** The 0019 guard rules in memory (60 s between codes is modelled by a flag here). */
function fakeGuard(opts: { wait?: number; lockedFor?: number } = {}) {
  const failures = new Map<string, number>();
  const sent: string[] = [];
  const guard: OtpGuard = {
    send: async (key) => {
      if (opts.wait) return opts.wait;
      sent.push(key);
      return 0;
    },
    locked: async () => opts.lockedFor ?? 0,
    result: async (key, ok) => {
      const n = ok ? 0 : (failures.get(key) ?? 0) + 1;
      failures.set(key, n);
      return n;
    },
  };
  return { guard, sent, failures };
}

const SESSION = { access_token: "a.b.c", refresh_token: "r" };

describe("sign-up with a mobile code", () => {
  it("creates the account through Supabase Auth with the number in E.164 and sends a code", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: { id: "u", phone_confirmed_at: null } });
    const { guard, sent } = fakeGuard();
    const r = await sendSignUpCode(auth, guard, {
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
    expect(sent).toEqual([guardKey("signup", "09121234567")]);
  });

  it("refuses a number that already has a verified account, in either way Auth reports it", async () => {
    const { guard } = fakeGuard();
    for (const answer of [
      { status: 422, body: { error_code: "user_already_exists", msg: "User already registered" } },
      { status: 200, body: { id: "u", phone_confirmed_at: "2026-12-28T00:00:00Z" } },
    ])
      expect(
        await sendSignUpCode(fakeAuth(answer).auth, guard, {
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
      { phone: "09121234567", password: "Strong-pass-1", fullName: "" },
      async () => "owner-id",
    );
    expect(r).toEqual({ ok: false, reason: "taken" });
    expect(calls).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("does not call Supabase Auth while the number must wait", async () => {
    const { auth, calls } = fakeAuth();
    const r = await sendSignUpCode(auth, fakeGuard({ wait: 42 }).guard, {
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
    const r = await verifyCode(auth, guard, {
      phone: "09121234567",
      code: "123456",
      purpose: "signup",
    });
    expect(r).toEqual({ ok: true, session: SESSION });
    expect(calls[0]).toMatchObject({
      path: "/verify",
      body: { type: "sms", phone: "+989121234567", token: "123456" },
    });
    expect(failures.get(guardKey("signup", "09121234567"))).toBe(0);
  });

  it("a wrong or expired code counts down, the fifth locks the number", async () => {
    const { guard } = fakeGuard();
    const wrong = { status: 403, body: { error_code: "otp_expired" } };
    const answers = [];
    for (let i = 0; i < 5; i++)
      answers.push(
        await verifyCode(fakeAuth(wrong).auth, guard, {
          phone: "09121234567",
          code: "000000",
          purpose: "signup",
        }),
      );
    expect(answers[0]).toEqual({ ok: false, reason: "wrong_code", left: 4 });
    expect(answers[4]).toEqual({ ok: false, reason: "locked", seconds: 900 });
  });

  it("a locked number is not checked at all", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    const r = await verifyCode(auth, fakeGuard({ lockedFor: 600 }).guard, {
      phone: "09121234567",
      code: "123456",
      purpose: "recovery",
    });
    expect(r).toEqual({ ok: false, reason: "locked", seconds: 600 });
    expect(calls).toHaveLength(0);
  });
});

describe("password recovery by mobile", () => {
  it("asks Auth for a code without ever creating an account, and answers the same either way", async () => {
    const { auth, calls } = fakeAuth({ status: 400, body: { error_code: "otp_disabled" } });
    expect(await sendRecoveryCode(auth, fakeGuard().guard, "09121234567")).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      path: "/otp",
      body: { phone: "+989121234567", create_user: false },
    });
  });
});

describe("older accounts move to a verified mobile", () => {
  const me = { id: "legacy", token: "user.jwt.token", hasMobile: false };
  it("asks Auth to put the number on the same account, with the user's own token", async () => {
    const { auth, calls } = fakeAuth();
    const audit = vi.fn();
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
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
      me,
      "09121234567",
      async () => null,
      vi.fn(),
    );
    expect(r).toEqual({ ok: false, reason: "taken" });
  });

  it("an account that already has a verified mobile cannot swap it here", async () => {
    const { auth, calls } = fakeAuth();
    const r = await sendLinkCode(
      auth,
      fakeGuard().guard,
      { ...me, hasMobile: true },
      "09121234567",
      async () => null,
      vi.fn(),
    );
    expect(r).toEqual({ ok: false, reason: "has_mobile" });
    expect(calls).toHaveLength(0);
  });

  it("the code is checked as a phone change and the move is audited", async () => {
    const { auth, calls } = fakeAuth({ status: 200, body: SESSION });
    const audit = vi.fn();
    const r = await verifyLinkCode(
      auth,
      fakeGuard().guard,
      { id: "legacy" },
      { phone: "09121234567", code: "654321" },
      audit,
    );
    expect(r).toEqual({ ok: true, session: SESSION });
    expect(calls[0]!.body).toMatchObject({ type: "phone_change", token: "654321" });
    expect(audit).toHaveBeenCalledWith("mobile_linked", { user: "legacy", mobile: "0912***67" });
  });

  it("keeps numbers out of the guard table and the audit log", () => {
    expect(guardKey("signup", "09121234567")).toMatch(/^[0-9a-f]{64}$/);
    expect(guardKey("signup", "09121234567")).not.toBe(guardKey("recovery", "09121234567"));
    expect(maskMobile("09121234567")).toBe("0912***67");
  });
});
