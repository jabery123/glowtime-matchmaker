import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  adminSignIn,
  guardKey,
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
  async begin(key) {
    const { data, error } = await supabaseAdmin.rpc("otp_guard_begin", { _key: key });
    const row = data?.[0];
    if (error || !row) throw new Error("OTP guard unavailable");
    return { lockedSeconds: row.locked_seconds, attempt: row.attempt };
  },
  async success(key) {
    const { error } = await supabaseAdmin.rpc("otp_guard_success", { _key: key });
    if (error) throw new Error("OTP guard unavailable");
  },
};

/** One guard key per number (fails closed without OTP_GUARD_SECRET). */
const otpKey = (m: string) => guardKey(process.env["OTP_GUARD_SECRET"], "otp", m);
const adminKey = (m: string) => guardKey(process.env["OTP_GUARD_SECRET"], "admin", m);

/** The account whose verified mobile this is (service role, 0019). */
async function accountFor(mobile: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.rpc("account_for_mobile", { _mobile: mobile });
  if (error) throw new Error("account lookup failed");
  return data;
}

/** admin_audit_log row with the service role; details never hold a full number, code or token. */
async function writeAudit(actor: string | null, action: string, detail: Record<string, unknown>) {
  const { error } = await supabaseAdmin
    .from("admin_audit_log")
    .insert({ actor_user_id: actor, action, detail: detail as never });
  if (error) console.error("[account] audit not written", error.code);
}
const audit = (actor: string) => (action: string, detail: Record<string, unknown>) =>
  writeAudit(actor, action, detail);

/** Older account recorded by 0019 and not moved yet. */
async function isLegacy(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("legacy_accounts")
    .select("retired_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("legacy lookup failed");
  return Boolean(data && !data.retired_at);
}

async function hasVerifiedMobile(db: { from: typeof supabaseAdmin.from }, userId: string) {
  const { data } = await db
    .from("profiles")
    .select("phone_verified_at")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data?.phone_verified_at);
}

/** Sign-up, step 1: account created unconfirmed, a code goes to the number. */
export const startMobileSignUp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ fullName: personName, phone: mobile, password }).parse(d))
  .handler(async ({ data }) =>
    sendSignUpCode(authApi(), guard, otpKey(data.phone), data, accountFor, async (userId) => {
      const { data: started, error } = await supabaseAdmin.rpc("begin_mobile_signup", {
        _user: userId,
      });
      if (error || started !== true) throw new Error("Mobile sign-up could not be registered");
    }),
  );

/** Password recovery, step 1: a code to the number of an existing account (same answer otherwise). */
export const startMobileRecovery = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: mobile }).parse(d))
  .handler(async ({ data }) => sendRecoveryCode(authApi(), guard, otpKey(data.phone), data.phone));

/** Step 2 of sign-up and recovery: the code, checked by Supabase Auth; a session on success. */
export const confirmMobileCode = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ phone: mobile, code: otp, purpose: z.enum(["signup", "recovery"]) }).parse(d),
  )
  .handler(async ({ data }) =>
    verifyCode(authApi(), guard, otpKey(data.phone), data, async (session) => {
      const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(
        session.access_token,
      );
      if (authError || !authData.user) throw new Error("Verified account could not be identified");
      if (data.purpose === "signup") {
        const { data: registered, error } = await supabaseAdmin.rpc("register_mobile_identity", {
          _user: authData.user.id,
        });
        if (error || registered !== true)
          throw new Error("Mobile identity registration was not completed");
      } else {
        const { data: active, error } = await supabaseAdmin.rpc("mobile_identity_is_active", {
          _user: authData.user.id,
        });
        if (error || active !== true)
          throw new Error("Only an active mobile account can recover its password");
      }
    }),
  );

const bearer = () => getRequest()?.headers.get("authorization")?.replace("Bearer ", "") ?? "";

/** Older email / Google account: send a code to the mobile it moves to (same account id). */
export const startMobileLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phone: mobile }).parse(d))
  .handler(async ({ data, context }) =>
    sendLinkCode(
      authApi(),
      guard,
      otpKey(data.phone),
      {
        id: context.userId,
        token: bearer(),
        hasMobile: await hasVerifiedMobile(context.supabase, context.userId),
        legacy: await isLegacy(context.userId),
      },
      data.phone,
      accountFor,
      audit(context.userId),
    ),
  );

/** Older account, step 2: the code; Supabase Auth confirms the number on the same account. */
export const confirmMobileLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ phone: mobile, code: otp }).parse(d))
  .handler(async ({ data, context }) =>
    verifyLinkCode(
      authApi(),
      guard,
      otpKey(data.phone),
      { id: context.userId },
      data,
      audit(context.userId),
      async (userId, keepSession) => {
        const { data: retired, error } = await supabaseAdmin.rpc("retire_legacy_login", {
          _user: userId,
          _keep_session: keepSession,
        });
        if (error || retired !== true)
          throw new Error("Legacy email and OAuth identities were not safely retired");
        return true;
      },
    ),
  );

/**
 * The /auth/legacy page right after an email / OAuth sign-in: only an older account that has not
 * moved yet may continue (to /auth/verify-mobile). Anything else is told to use the mobile sign-in,
 * and the page signs the session out again.
 */
export const checkLegacySignIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: active, error } = await supabaseAdmin.rpc("mobile_identity_is_active", {
      _user: context.userId,
    });
    if (error) throw new Error("Mobile identity status could not be checked");
    if (active === true) return { ok: false as const, reason: "moved" as const };
    if (!(await isLegacy(context.userId))) {
      await writeAudit(context.userId, "legacy_sign_in_refused", {});
      return { ok: false as const, reason: "not_legacy" as const };
    }
    return { ok: true as const };
  });

/** Central admin sign-in, entirely on the server (account.server adminSignIn). */
export const signInAsAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ phone: mobile, password: z.string().min(1).max(72) }).parse(d))
  .handler(async ({ data }) => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    return adminSignIn(authApi(), guard, adminKey(data.phone), data, {
      accountFor,
      audit: writeAudit,
      isAdmin: async (token) => {
        const res = await fetch(`${url}/rest/v1/rpc/is_platform_admin`, {
          method: "POST",
          headers: {
            apikey: key ?? "",
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: "{}",
        });
        return res.ok && (await res.json()) === true;
      },
    });
  });

/** Whether the signed-in account is a platform admin (server check, for the admin pages' guard). */
export const getAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireVerifiedMobile])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("is_platform_admin");
    return { admin: !error && data === true };
  });
