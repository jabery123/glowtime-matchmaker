/**
 * Mobile identity on the server: one-time codes (OTP) for sign-up, password recovery and moving an
 * older email / Google account to a verified mobile. Supabase Auth sends and checks every code (Send
 * SMS hook or SMS provider); this module adds what Auth does not: a per-number send throttle and a
 * failed-code lockout (public.auth_otp_guard, 0019, service role only), and the refusal to move a
 * number that already belongs to another account. No code, password or token is ever logged.
 */
import { createHash } from "node:crypto";
import { toAuthPhone } from "./phone-auth";

/** What the browser gets after a verified code: a Supabase session it stores with setSession. */
export type SessionTokens = { access_token: string; refresh_token: string };

export type CodeSent = { ok: true } | { ok: false; reason: "wait"; seconds: number } | Refused;
export type CodeChecked =
  | { ok: true; session: SessionTokens }
  | { ok: false; reason: "wrong_code"; left: number }
  | { ok: false; reason: "locked"; seconds: number }
  | Refused;
type Refused = {
  ok: false;
  reason: "taken" | "has_mobile" | "weak_password" | "not_allowed" | "failed";
};

/** Supabase Auth's REST answers, as far as this module reads them. */
type AuthAnswer = { status: number; body: Record<string, unknown> };

export interface AuthApi {
  /** POST/PUT `${SUPABASE_URL}/auth/v1${path}` with the project's publishable key (and a user token). */
  call(method: "POST" | "PUT", path: string, body: object, token?: string): Promise<AuthAnswer>;
}

/** The 0019 guard functions, called with the service role. */
export interface OtpGuard {
  send(key: string): Promise<number>;
  locked(key: string): Promise<number>;
  result(key: string, ok: boolean): Promise<number>;
}

export const MAX_CODE_FAILURES = 5;

/** The guard key: a hash of what the code is for and the number, so the table holds no numbers. */
export const guardKey = (purpose: "signup" | "recovery" | "link", mobile: string) =>
  createHash("sha256").update(`${purpose}:${mobile}`).digest("hex");

const code = (b: Record<string, unknown>) =>
  String(b["error_code"] ?? b["code"] ?? "") + " " + String(b["msg"] ?? b["message"] ?? "");
const taken = (b: Record<string, unknown>) =>
  /user_already_exists|phone_exists|already (been )?registered|already exists/i.test(code(b));

/**
 * Sign-up step 1: Supabase Auth creates the account unconfirmed and sends a code to the number. The
 * account cannot sign in (Auth refuses "phone not confirmed") until verifyCode below succeeds.
 */
export async function sendSignUpCode(
  auth: AuthApi,
  guard: OtpGuard,
  input: { phone: string; password: string; fullName: string },
  /** The account already verified with this number (0019 account_for_mobile), if any. */
  accountFor: (mobile: string) => Promise<string | null> = async () => null,
): Promise<CodeSent> {
  // A verified number never gets a second account (and no code is spent on it).
  if (await accountFor(input.phone)) return { ok: false, reason: "taken" };
  const wait = await guard.send(guardKey("signup", input.phone));
  if (wait > 0) return { ok: false, reason: "wait", seconds: wait };
  const r = await auth.call("POST", "/signup", {
    phone: toAuthPhone(input.phone),
    password: input.password,
    data: { full_name: input.fullName },
  });
  if (r.status < 300) {
    // A confirmed account answers with a session-less copy of nothing new on some Auth versions;
    // a number that already has a verified account must never get a second one.
    const user = (r.body["user"] ?? r.body) as Record<string, unknown>;
    if (user["phone_confirmed_at"]) return { ok: false, reason: "taken" };
    return { ok: true };
  }
  if (taken(r.body)) return { ok: false, reason: "taken" };
  if (/weak_password|password/i.test(code(r.body))) return { ok: false, reason: "weak_password" };
  if (r.status === 429) return { ok: false, reason: "wait", seconds: 60 };
  return { ok: false, reason: "failed" };
}

/**
 * Recovery step 1: a sign-in code for an existing, verified account (Auth never creates one here).
 * The answer is the same whether or not the number has an account, so the page reveals nothing.
 */
export async function sendRecoveryCode(
  auth: AuthApi,
  guard: OtpGuard,
  phone: string,
): Promise<CodeSent> {
  const wait = await guard.send(guardKey("recovery", phone));
  if (wait > 0) return { ok: false, reason: "wait", seconds: wait };
  const r = await auth.call("POST", "/otp", { phone: toAuthPhone(phone), create_user: false });
  if (r.status === 429) return { ok: false, reason: "wait", seconds: 60 };
  return { ok: true };
}

/**
 * Step 2 of sign-up and recovery: Supabase Auth checks the code (and its expiry). Five wrong codes lock
 * the number for 15 minutes, whatever Auth would still accept.
 */
export async function verifyCode(
  auth: AuthApi,
  guard: OtpGuard,
  input: { phone: string; code: string; purpose: "signup" | "recovery" },
): Promise<CodeChecked> {
  return checked(guard, guardKey(input.purpose, input.phone), () =>
    auth.call("POST", "/verify", {
      type: "sms",
      phone: toAuthPhone(input.phone),
      token: input.code,
    }),
  );
}

/**
 * Older email / Google / Lovable account, step 1: ask Supabase Auth to put this number on the same
 * account (same user id, so every membership, booking and history stays); Auth sends a code to it.
 * A number that is already verified on another account is refused and the attempt is recorded; two
 * accounts are never merged.
 */
export async function sendLinkCode(
  auth: AuthApi,
  guard: OtpGuard,
  me: { id: string; token: string; hasMobile: boolean },
  phone: string,
  accountFor: (mobile: string) => Promise<string | null>,
  audit: (action: string, detail: Record<string, unknown>) => Promise<void>,
): Promise<CodeSent> {
  if (me.hasMobile) return { ok: false, reason: "has_mobile" };
  const owner = await accountFor(phone);
  if (owner && owner !== me.id) {
    await audit("mobile_link_conflict", { user: me.id, mobile: maskMobile(phone), owner });
    return { ok: false, reason: "taken" };
  }
  const wait = await guard.send(guardKey("link", phone));
  if (wait > 0) return { ok: false, reason: "wait", seconds: wait };
  const r = await auth.call("PUT", "/user", { phone: toAuthPhone(phone) }, me.token);
  if (r.status < 300) return { ok: true };
  if (taken(r.body)) {
    await audit("mobile_link_conflict", { user: me.id, mobile: maskMobile(phone) });
    return { ok: false, reason: "taken" };
  }
  if (r.status === 429) return { ok: false, reason: "wait", seconds: 60 };
  return { ok: false, reason: "failed" };
}

/** Older account, step 2: the code proves the number; Auth confirms it on the same user id. */
export async function verifyLinkCode(
  auth: AuthApi,
  guard: OtpGuard,
  me: { id: string },
  input: { phone: string; code: string },
  audit: (action: string, detail: Record<string, unknown>) => Promise<void>,
): Promise<CodeChecked> {
  const result = await checked(guard, guardKey("link", input.phone), () =>
    auth.call("POST", "/verify", {
      type: "phone_change",
      phone: toAuthPhone(input.phone),
      token: input.code,
    }),
  );
  if (result.ok) await audit("mobile_linked", { user: me.id, mobile: maskMobile(input.phone) });
  return result;
}

async function checked(
  guard: OtpGuard,
  key: string,
  verify: () => Promise<AuthAnswer>,
): Promise<CodeChecked> {
  const locked = await guard.locked(key);
  if (locked > 0) return { ok: false, reason: "locked", seconds: locked };
  const r = await verify();
  const access = r.body["access_token"];
  const refresh = r.body["refresh_token"];
  if (r.status < 300 && typeof access === "string" && typeof refresh === "string") {
    await guard.result(key, true);
    return { ok: true, session: { access_token: access, refresh_token: refresh } };
  }
  if (r.status >= 500) return { ok: false, reason: "failed" };
  const failures = await guard.result(key, false);
  if (failures >= MAX_CODE_FAILURES) return { ok: false, reason: "locked", seconds: 15 * 60 };
  return { ok: false, reason: "wrong_code", left: MAX_CODE_FAILURES - failures };
}

/** 0912***67: enough to tell numbers apart in the audit log without storing them. */
export const maskMobile = (mobile: string) => `${mobile.slice(0, 4)}***${mobile.slice(-2)}`;
