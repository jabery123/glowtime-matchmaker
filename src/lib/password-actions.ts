/**
 * Password reset and change through Supabase Auth's own calls. Nothing here stores a password
 * or a token: Supabase Auth holds both. The auth client is passed in so tests can stand in for it.
 */
import {
  checkNewPassword,
  explainNewPasswordError,
  isValidEmail,
  normalizePasswordDigits,
  signInWithAnyDigits,
} from "@/lib/password-rules";

type AuthError = { message: string } | null;

/** The part of `supabase.auth` these flows use. */
export interface PasswordAuth {
  resetPasswordForEmail(
    email: string,
    options: { redirectTo: string },
  ): Promise<{ error: AuthError }>;
  updateUser(attrs: { password: string }): Promise<{ error: AuthError }>;
  signInWithPassword(
    creds: { email: string; password: string } | { phone: string; password: string },
  ): Promise<{ error: AuthError }>;
  signOut(options: { scope: "global" | "local" | "others" }): Promise<{ error: AuthError }>;
}

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

/** Same words whether or not an account has this email, so the screen never reveals one. */
export const RESET_SENT =
  "اگر حسابی با این ایمیل وجود داشته باشد، لینک تعیین رمز جدید به آن فرستاده شد. صندوق ورودی و پوشه هرزنامه را ببینید؛ اگر تا چند دقیقه نرسید، دوباره درخواست دهید.";

export async function requestPasswordReset(
  auth: PasswordAuth,
  email: string,
  redirectTo: string,
): Promise<ActionResult> {
  const address = email.trim();
  if (!isValidEmail(address)) return { ok: false, message: "ایمیل واردشده درست نیست." };
  try {
    const { error } = await auth.resetPasswordForEmail(address, { redirectTo });
    if (error) {
      // Only reasons that say nothing about the account are shown; everything else reads as sent.
      // The project-wide email rate limit is not tied to one account. The per-account
      // "only request this after N seconds" reason is, so it reads as sent.
      if (/rate limit|too many/i.test(error.message) && !/security purposes/i.test(error.message))
        return { ok: false, message: "درخواست‌ها زیاد بود. یک دقیقه بعد دوباره تلاش کنید." };
      // A failed send (e.g. SMTP) only happens for an existing account, so it must read like
      // success too; it is logged for the team and the sent message already says to retry.
      console.error("[auth] password reset request failed", error.message);
      return { ok: true, message: RESET_SENT };
    }
    return { ok: true, message: RESET_SENT };
  } catch {
    return { ok: false, message: "ارتباط برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید." };
  }
}

/**
 * Sets the password from a recovery-link session, then signs out everywhere so neither the
 * link's session nor any older one stays usable: the user signs in again with the new password.
 */
export async function completePasswordRecovery(
  auth: PasswordAuth,
  password: string,
  confirm: string,
): Promise<ActionResult> {
  password = normalizePasswordDigits(password);
  confirm = normalizePasswordDigits(confirm);
  const problem = checkNewPassword(password, confirm);
  if (problem) return { ok: false, message: problem };
  try {
    const { error } = await auth.updateUser({ password });
    if (error) return { ok: false, message: explainNewPasswordError(error.message) };
  } catch {
    return { ok: false, message: "ارتباط برقرار نشد. دوباره تلاش کنید." };
  }
  let signOutFailed = false;
  try {
    const { error } = await auth.signOut({ scope: "global" });
    signOutFailed = Boolean(error);
  } catch {
    signOutFailed = true;
  }
  return {
    ok: true,
    message: signOutFailed
      ? "رمز عبور تغییر کرد، اما خروج از همه دستگاه‌ها کامل نشد. برای امنیت، نشست‌های فعال دیگر را از تنظیمات حساب Supabase بررسی کنید."
      : "رمز عبور شما تغییر کرد. اکنون با رمز جدید وارد شوید.",
  };
}

/**
 * Changes the password of a signed-in user. The current password is checked by signing in
 * with it (fresh authentication, which also satisfies Supabase's secure password change);
 * after the change every other device is signed out and this one stays signed in.
 */
export async function changePassword(
  auth: PasswordAuth,
  /** How the account signs in: its email, or its mobile in Supabase Auth form (+989...). */
  login: { email: string } | { phone: string },
  current: string,
  password: string,
  confirm: string,
): Promise<ActionResult> {
  if (!current) return { ok: false, message: "رمز فعلی را وارد کنید." };
  password = normalizePasswordDigits(password);
  confirm = normalizePasswordDigits(confirm);
  const problem = checkNewPassword(password, confirm);
  if (problem) return { ok: false, message: problem };
  if (password === normalizePasswordDigits(current))
    return { ok: false, message: "رمز جدید باید با رمز فعلی فرق داشته باشد." };
  try {
    const check = await signInWithAnyDigits(current, (pw) =>
      auth.signInWithPassword({ ...login, password: pw }),
    );
    if (check.error) {
      if (/invalid login credentials/i.test(check.error.message))
        return { ok: false, message: "رمز فعلی درست نیست." };
      return { ok: false, message: explainNewPasswordError(check.error.message) };
    }
    const { error } = await auth.updateUser({ password });
    if (error) return { ok: false, message: explainNewPasswordError(error.message) };
  } catch {
    return { ok: false, message: "ارتباط برقرار نشد. دوباره تلاش کنید." };
  }
  let signOutFailed = false;
  try {
    const { error } = await auth.signOut({ scope: "others" });
    signOutFailed = Boolean(error);
  } catch {
    signOutFailed = true;
  }
  return {
    ok: true,
    message: signOutFailed
      ? "رمز عبور تغییر کرد، اما بستن نشست دستگاه‌های دیگر کامل نشد. نشست‌های فعال را از تنظیمات امنیتی بررسی کنید."
      : "رمز عبور تغییر کرد. ورود شما در دستگاه‌های دیگر بسته شد.",
  };
}
