import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  sendLinkCode,
  sendRecoveryCode,
  sendSignUpCode,
  verifyCode,
  verifyLinkCode,
  type AuthApi,
  type OtpGuard,
} from "./account.server";
import { normalizePhone } from "./format";
import { MIN_PASSWORD_LENGTH } from "./password-rules";
import { cleanMobile, cleanPersonName } from "./registration-rules";
import { requireVerifiedMobile } from "./verified-mobile";

const mobile = z
  .string()
  .max(20)
  .transform((raw, ctx) => {
    const clean = cleanMobile(raw);
    if (clean === null) {
      ctx.addIssue({ code: "custom", message: "Not a mobile number" });
      return z.NEVER;
    }
    return clean;
  });
// Persian / Arabic digits become ASCII (and spaces go) before the 6-digit check.
const otp = z
  .string()
  .max(12)
  .transform((raw) => normalizePhone(raw))
  .pipe(z.string().regex(/^[0-9]{6}$/));
const password = z.string().min(MIN_PASSWORD_LENGTH).max(72);
// Optional at sign-up (the profile step asks for it later); when given it must be a real name.
const personName = z.string().transform((raw, ctx) => {
  if (raw.trim() === "") return "";
  const clean = cleanPersonName(raw);
  if (clean === null) {
    ctx.addIssue({ code: "custom", message: "Name must be 2 to 80 characters" });
    return z.NEVER;
  }
  return clean;
});

/** Supabase Auth's REST API with the project's publishable key (server side, no session kept). */
function authApi(): AuthApi {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Missing Supabase environment variables");
  return {
    async call(method, path, body, token) {
      const res = await fetch(`${url}/auth/v1${path}`, {
        method,
        headers: {
          apikey: key,
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = {};
      }
      return { status: res.status, body: parsed };
    },
  };
}

/** The 0019 guard functions with the service role. */
const guard: OtpGuard = {
  async send(key) {
    const { data, error } = await supabaseAdmin.rpc("otp_guard_send", { _key: key });
    if (error) throw new Error("OTP guard unavailable");
    return data;
  },
  async locked(key) {
    const { data, error } = await supabaseAdmin.rpc("otp_guard_locked", { _key: key });
    if (error) throw new Error("OTP guard unavailable");
    return data;
  },
  async result(key, ok) {
    const { data, error } = await supabaseAdmin.rpc("otp_guard_result", { _key: key, _ok: ok });
    if (error) throw new Error("OTP guard unavailable");
    return data;
  },
};

/** The account whose verified mobile this is (service role, 0019). */
async function accountFor(mobile: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.rpc("account_for_mobile", { _mobile: mobile });
  if (error) throw new Error("account lookup failed");
  return data;
}

const audit = (actor: string) => async (action: string, detail: Record<string, unknown>) => {
  const { error } = await supabaseAdmin
    .from("admin_audit_log")
    .insert({ actor_user_id: actor, action, detail: detail as never });
  if (error) console.error("[account] audit not written", error.code);
};

/** Sign-up, step 1: account created unconfirmed, a code goes to the number. */
export const startMobileSignUp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ fullName: personName, phone: mobile, password }).parse(d))
  .handler(async ({ data }) => sendSignUpCode(authApi(), guard, data, accountFor));

/** Password recovery, step 1: a code to the number of an existing account (same answer otherwise). */
export const startMobileRecovery = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: mobile }).parse(d))
  .handler(async ({ data }) => sendRecoveryCode(authApi(), guard, data.phone));

/** Step 2 of sign-up and recovery: the code, checked by Supabase Auth; a session on success. */
export const confirmMobileCode = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ phone: mobile, code: otp, purpose: z.enum(["signup", "recovery"]) }).parse(d),
  )
  .handler(async ({ data }) => verifyCode(authApi(), guard, data));

const bearer = () => getRequest()?.headers.get("authorization")?.replace("Bearer ", "") ?? "";

/** Older email / Google account: send a code to the mobile it moves to (same account id). */
export const startMobileLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phone: mobile }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase
      .from("profiles")
      .select("phone_verified_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    return sendLinkCode(
      authApi(),
      guard,
      { id: context.userId, token: bearer(), hasMobile: Boolean(row?.phone_verified_at) },
      data.phone,
      accountFor,
      audit(context.userId),
    );
  });

/** Older account, step 2: the code; Supabase Auth confirms the number on the same account. */
export const confirmMobileLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phone: mobile, code: otp }).parse(d))
  .handler(async ({ data, context }) =>
    verifyLinkCode(authApi(), guard, { id: context.userId }, data, audit(context.userId)),
  );

/**
 * Central admin sign-in: after mobile + password, the server checks platform_admins (never anything
 * the browser sends) and records the sign-in or the refusal.
 */
export const confirmAdminSignIn = createServerFn({ method: "POST" })
  .middleware([requireVerifiedMobile])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("is_platform_admin");
    const allowed = !error && data === true;
    await audit(context.userId)(allowed ? "admin_sign_in" : "admin_sign_in_refused", {});
    return { ok: allowed };
  });

/** Whether the signed-in account is a platform admin (server check, for the admin pages' guard). */
export const getAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireVerifiedMobile])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("is_platform_admin");
    return { admin: !error && data === true };
  });
