/**
 * Password reset and change through Supabase Auth's own calls. Nothing here stores a password
 * or a token: Supabase Auth holds both. The auth client is passed in so tests can stand in for it.
 */
import { checkNewPassword, explainNewPasswordError } from "@/lib/password-rules";

type AuthError = { message: string } | null;

/** The part of `supabase.auth` these flows use. */
export interface PasswordAuth {
  updateUser(attrs: { password: string }): Promise<{ error: AuthError }>;
  signInWithPassword(creds: { phone: string; password: string }): Promise<{ error: AuthError }>;
  signOut(options: { scope: "global" | "local" | "others" }): Promise<{ error: AuthError }>;
}

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

/**
 * Sets the password from the session a recovery code gave (mobile OTP), then signs out everywhere so
 * neither that session nor any older one stays usable: the user signs in again with the new password.
 */
export async function completePasswordRecovery(
  auth: PasswordAuth,
  password: string,
  confirm: string,
): Promise<ActionResult> {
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
  /** The account's mobile in Supabase Auth form (+989...). */
  login: { phone: string },
  current: string,
  password: string,
  confirm: string,
): Promise<ActionResult> {
  if (!current) return { ok: false, message: "رمز فعلی را وارد کنید." };
  const problem = checkNewPassword(password, confirm);
  if (problem) return { ok: false, message: problem };
  if (password === current)
    return { ok: false, message: "رمز جدید باید با رمز فعلی فرق داشته باشد." };
  try {
    const check = await auth.signInWithPassword({ ...login, password: current });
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
