/**
 * Mobile identity on the server: one-time codes (OTP) for sign-up, password recovery and moving an
 * older email / Google account to a verified mobile. Supabase Auth sends and checks every code (Send
 * SMS hook or SMS provider); this module adds what Auth does not: a per-number send throttle and a
 * failed-code lockout (public.auth_otp_guard, 0019, service role only), and the refusal to move a
 * number that already belongs to another account. No code, password or token is ever logged.
 */
import { createHmac } from "node:crypto";
import { toAuthPhone } from "./phone-auth";

/** What the browser gets after a verified code: a Supabase session it stores with setSession. */
export type SessionTokens = { access_token: string; refresh_token: string };

export type CodeSent = { ok: true } | { ok: false; reason: "wait"; seconds: number } | Refused;
export type AdminSignIn =
  | { ok: true; session: SessionTokens }
  | { ok: false; reason: "invalid" | "not_admin" | "failed" }
  | { ok: false; reason: "locked"; seconds: number };
export type CodeChecked =
  | { ok: true; session: SessionTokens }
  | { ok: false; reason: "wrong_code"; left: number }
  | { ok: false; reason: "locked"; seconds: number }
  | Refused;
type Refused = {
  ok: false;
  reason: "taken" | "has_mobile" | "not_legacy" | "weak_password" | "not_allowed" | "failed";
};

/** Supabase Auth's REST answers, as far as this module reads them. */
type AuthAnswer = { status: number; body: Record<string, unknown> };

export interface AuthApi {
  /** POST/PUT `${SUPABASE_URL}/auth/v1${path}` with the project's publishable key (and a user token). */
  call(method: "POST" | "PUT", path: string, body: object, token?: string): Promise<AuthAnswer>;
}

/** The 0019 guard functions, called with the service role. */
export interface OtpGuard {
  /** Seconds to wait before a code may be sent (0 = send, counted). */
  send(key: string): Promise<number>;
  /** Takes one attempt atomically before a check: locked seconds, else this attempt's number. */
  begin(key: string): Promise<{ lockedSeconds: number; attempt: number }>;
  success(key: string): Promise<void>;
}

export const MAX_CODE_FAILURES = 5;

/**
 * The guard key: an HMAC of the number under a server-only secret (OTP_GUARD_SECRET), one key per
 * number for sign-up, recovery and mobile move together, and a separate one for admin passwords.
 * Without the secret nothing is sent or checked (fail closed): there is no plain-hash fallback.
 */
export function guardKey(
  secret: string | undefined,
  kind: "otp" | "admin",
  mobile: string,
): string {
  if (!secret || secret.length < 32) throw new Error("OTP_GUARD_SECRET is not configured");
  return createHmac("sha256", secret).update(`${kind}:${mobile}`).digest("hex");
}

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
  key: string,
  input: { phone: string; password: string; fullName: string },
  /** The account already verified with this number (0019 account_for_mobile), if any. */
  accountFor: (mobile: string) => Promise<string | null> = async () => null,
  beginSignup?: (userId: string) => Promise<void>,
): Promise<CodeSent> {
  // A verified number never gets a second account (and no code is spent on it).
  if (await accountFor(input.phone)) return { ok: false, reason: "taken" };
  const wait = await guard.send(key);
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
    const userId = typeof user["id"] === "string" ? user["id"] : null;
    if (!userId) return { ok: false, reason: "failed" };
    await beginSignup?.(userId);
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
  key: string,
  phone: string,
): Promise<CodeSent> {
  const wait = await guard.send(key);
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
  key: string,
  input: { phone: string; code: string },
  onVerified?: (session: SessionTokens) => Promise<void>,
): Promise<CodeChecked> {
  const result = await checked(guard, key, () =>
    auth.call("POST", "/verify", {
      type: "sms",
      phone: toAuthPhone(input.phone),
      token: input.code,
    }),
  );
  if (result.ok && onVerified) {
    try {
      await onVerified(result.session);
    } catch (error) {
      await auth.call("POST", "/logout?scope=local", {}, result.session.access_token).catch(() => undefined);
      throw error;
    }
  }
  return result;
}

/**
 * Older email / Google / Lovable account, step 1: ask Supabase Auth to put this number on the same
 * account (same user id, so every membership, booking and history stays); Auth sends a code to it.
 * Only accounts recorded as older ones (0019 legacy_accounts, not yet moved) may do this. A number that
 * is already verified on another account is refused and the attempt is recorded; two accounts are
 * never merged.
 */
export async function sendLinkCode(
  auth: AuthApi,
  guard: OtpGuard,
  key: string,
  me: { id: string; token: string; hasMobile: boolean; legacy: boolean },
  phone: string,
  accountFor: (mobile: string) => Promise<string | null>,
  audit: (action: string, detail: Record<string, unknown>) => Promise<void>,
): Promise<CodeSent> {
  if (me.hasMobile && !me.legacy) return { ok: false, reason: "has_mobile" };
  if (!me.legacy) return { ok: false, reason: "not_legacy" };
  const owner = await accountFor(phone);
  if (owner && owner !== me.id) {
    await audit("mobile_link_conflict", { user: me.id, mobile: maskMobile(phone), owner });
    return { ok: false, reason: "taken" };
  }
  const wait = await guard.send(key);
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

/**
 * Older account, step 2: the code proves the number; Auth confirms it on the same user id. Then the
 * account's email / OAuth sign-in is retired (0019 retire_legacy_login): only the new session stays.
 */
export async function verifyLinkCode(
  auth: AuthApi,
  guard: OtpGuard,
  key: string,
  me: { id: string },
  input: { phone: string; code: string },
  audit: (action: string, detail: Record<string, unknown>) => Promise<void>,
  retire: (userId: string, keepSession: string) => Promise<boolean>,
): Promise<CodeChecked> {
  const result = await checked(guard, key, () =>
    auth.call("POST", "/verify", {
      type: "phone_change",
      phone: toAuthPhone(input.phone),
      token: input.code,
    }),
  );
  if (result.ok) {
    try {
      const keepSession = sessionIdOf(result.session.access_token);
      const retired = await retire(me.id, keepSession);
      if (retired !== true) throw new Error("Legacy identity retirement was not completed");
      await audit("mobile_linked", { user: me.id, mobile: maskMobile(input.phone) });
    } catch (error) {
      await auth.call("POST", "/logout?scope=local", {}, result.session.access_token).catch(() => undefined);
      throw error;
    }
  }
  return result;
}

async function checked(
  guard: OtpGuard,
  key: string,
  verify: () => Promise<AuthAnswer>,
): Promise<CodeChecked> {
  // The attempt is counted before Auth sees the code, so parallel guesses share the five tries.
  const { lockedSeconds, attempt } = await guard.begin(key);
  if (lockedSeconds > 0) return { ok: false, reason: "locked", seconds: lockedSeconds };
  const r = await verify();
  const access = r.body["access_token"];
  const refresh = r.body["refresh_token"];
  if (r.status < 300 && typeof access === "string" && typeof refresh === "string") {
    await guard.success(key);
    return { ok: true, session: { access_token: access, refresh_token: refresh } };
  }
  if (r.status >= 500) return { ok: false, reason: "failed" };
  if (attempt >= MAX_CODE_FAILURES) return { ok: false, reason: "locked", seconds: 15 * 60 };
  return { ok: false, reason: "wrong_code", left: MAX_CODE_FAILURES - attempt };
}

/** The session id inside an access token Supabase Auth just issued (no signature check needed). */
export function sessionIdOf(accessToken: string): string {
  try {
    const part = accessToken.split(".")[1] ?? "";
    const json = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as {
      session_id?: unknown;
    };
    if (
      typeof json.session_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(json.session_id)
    ) throw new Error("Missing or invalid Supabase session_id");
    return json.session_id;
  } catch {
    throw new Error("Cannot safely preserve the new Supabase session");
  }
}

/**
 * Central admin sign-in on the server: mobile + password checked by Supabase Auth, then
 * platform_admins (through the database, with the new token). Every outcome is audited without the
 * number, password or token: admin_sign_in, admin_sign_in_refused (no admin right; the session is
 * ended at once), admin_sign_in_failed (wrong password / unconfirmed number / Auth error, with the
 * account when the number has one), admin_sign_in_locked. Five failures lock the number 15 minutes.
 */
export async function adminSignIn(
  auth: AuthApi,
  guard: OtpGuard,
  key: string,
  input: { phone: string; password: string },
  deps: {
    isAdmin: (accessToken: string) => Promise<boolean>;
    accountFor: (mobile: string) => Promise<string | null>;
    audit: (actor: string | null, action: string, detail: Record<string, unknown>) => Promise<void>;
  },
): Promise<AdminSignIn> {
  const masked = maskMobile(input.phone);
  const { lockedSeconds, attempt } = await guard.begin(key);
  if (lockedSeconds > 0) {
    await deps.audit(await deps.accountFor(input.phone), "admin_sign_in_locked", {
      mobile: masked,
    });
    return { ok: false, reason: "locked", seconds: lockedSeconds };
  }
  const r = await auth.call("POST", "/token?grant_type=password", {
    phone: toAuthPhone(input.phone),
    password: input.password,
  });
  const access = r.body["access_token"];
  const refresh = r.body["refresh_token"];
  if (r.status >= 300 || typeof access !== "string" || typeof refresh !== "string") {
    const reason = /invalid_credentials|invalid login/i.test(code(r.body))
      ? "invalid_credentials"
      : /phone_not_confirmed|not confirmed/i.test(code(r.body))
        ? "phone_not_confirmed"
        : "auth_error";
    await deps.audit(await deps.accountFor(input.phone), "admin_sign_in_failed", {
      mobile: masked,
      reason,
      attempt,
    });
    return { ok: false, reason: reason === "auth_error" ? "failed" : "invalid" };
  }
  const userId = await deps.accountFor(input.phone);
  if (!(await deps.isAdmin(access))) {
    await auth.call("POST", "/logout?scope=local", {}, access);
    await guard.success(key); // the password was right; the refusal is about the right, not a guess
    await deps.audit(userId, "admin_sign_in_refused", { mobile: masked });
    return { ok: false, reason: "not_admin" };
  }
  await guard.success(key);
  await deps.audit(userId, "admin_sign_in", { mobile: masked });
  return { ok: true, session: { access_token: access, refresh_token: refresh } };
}

/** 0912***67: enough to tell numbers apart in the audit log without storing them. */
export const maskMobile = (mobile: string) => `${mobile.slice(0, 4)}***${mobile.slice(-2)}`;
