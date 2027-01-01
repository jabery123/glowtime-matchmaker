/**
 * Password rules and messages shared by the forgot, reset and change-password screens.
 * Everything here is pure so it can be tested without Supabase.
 */

export const MIN_PASSWORD_LENGTH = 8;
/** Supabase Auth hashes passwords with bcrypt, which ignores everything after 72 bytes. */
export const MAX_PASSWORD_BYTES = 72;

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Persian reason the new password cannot be used, or null when it is fine. */
/**
 * Persian (۰-۹) and Arabic-Indic (٠-٩) digits -> ASCII, so one password works from any keyboard.
 * Only digits change: no trim, no case change, every other character is kept as typed.
 */
export const normalizePasswordDigits = (password: string) =>
  password
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/**
 * Signs in with the digit-normalized password; when that is rejected and the typed password had
 * Persian/Arabic digits, retries it exactly as typed so passwords set before normalization keep working.
 */
export async function signInWithAnyDigits<E extends { message: string } | null>(
  password: string,
  attempt: (password: string) => Promise<{ error: E }>,
): Promise<{ error: E }> {
  const normalized = normalizePasswordDigits(password);
  const first = await attempt(normalized);
  if (!first.error || normalized === password) return first;
  if (!/invalid login credentials/i.test(first.error.message)) return first;
  return attempt(password);
}

export function checkNewPassword(password: string, confirm: string): string | null {
  if (!password.trim()) return "رمز عبور جدید را وارد کنید.";
  if ([...password].length < MIN_PASSWORD_LENGTH)
    return `رمز عبور باید دست‌کم ${toPersianDigits(MIN_PASSWORD_LENGTH)} نویسه باشد.`;
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES)
    return "رمز عبور خیلی بلند است. رمز کوتاه‌تری انتخاب کنید.";
  if (password !== confirm) return "رمز عبور و تکرار آن یکسان نیستند.";
  return null;
}

/** What the address bar says about a link from a password-reset email. */
export type RecoveryLinkState = "recovery" | "expired" | "invalid" | "none";

/**
 * Supabase sends the user back with `#access_token=…&type=recovery` (implicit flow),
 * `?code=…` (PKCE flow), or `error_code=otp_expired` / `error=…` when the link is used or old.
 */
export function readRecoveryLink(href: string): RecoveryLinkState {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return "none";
  }
  const params = new URLSearchParams(url.search);
  new URLSearchParams(url.hash.replace(/^#/, "")).forEach((v, k) => params.set(k, v));
  const errorCode = params.get("error_code") ?? "";
  const error = params.get("error") ?? "";
  const description = params.get("error_description") ?? "";
  if (errorCode || error) {
    if (/expired/i.test(errorCode) || /expired/i.test(description)) return "expired";
    return "invalid";
  }
  if (params.get("type") === "recovery" && params.get("access_token")) return "recovery";
  if (params.get("code")) return "recovery";
  return "none";
}

/** Supabase Auth's English reasons when setting a password, in Persian. */
export function explainNewPasswordError(message: string): string {
  if (/different from the old|same.?password|same as/i.test(message))
    return "رمز جدید باید با رمز قبلی فرق داشته باشد.";
  if (/weak|pwned|leaked|characters/i.test(message))
    return "این رمز عبور ضعیف است. رمز طولانی‌تر با حروف و عدد انتخاب کنید.";
  if (/reauthenticat/i.test(message))
    return "برای امنیت، یک بار خارج شوید، دوباره وارد شوید و سپس رمز را تغییر دهید.";
  if (/session|jwt|not authenticated|auth session missing/i.test(message))
    return "نشست شما معتبر نیست یا تمام شده است. دوباره وارد شوید.";
  if (/rate limit|too many|security purposes/i.test(message))
    return "تعداد تلاش زیاد بود. کمی بعد دوباره تلاش کنید.";
  return "رمز عبور تغییر نکرد. دوباره تلاش کنید.";
}

function toPersianDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!);
}

/** How long after the email link a recovery session may still set a password. */
export const RECOVERY_WINDOW_SECONDS = 60 * 60;

/**
 * True when an access token was issued for a password-recovery link: Supabase Auth signs the
 * sign-in method into the token's `amr` claim (`{ method: "recovery", timestamp }`). An ordinary
 * session (password, Google, Lovable) never carries it, so it cannot reach the reset form; an old
 * recovery session (past the window) cannot either. The token is not verified here (Supabase does
 * that when the password is saved); this only decides whether the form is shown.
 */
export function isRecoverySession(accessToken: string | undefined, nowSeconds: number): boolean {
  if (!accessToken) return false;
  try {
    const part = accessToken.split(".")[1];
    if (!part) return false;
    const json = atob(
      part
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(part.length / 4) * 4, "="),
    );
    const claims = JSON.parse(json) as { amr?: Array<{ method?: string; timestamp?: number }> };
    return (claims.amr ?? []).some(
      (a) =>
        a.method === "recovery" &&
        typeof a.timestamp === "number" &&
        nowSeconds - a.timestamp <= RECOVERY_WINDOW_SECONDS &&
        a.timestamp <= nowSeconds + 60,
    );
  } catch {
    return false;
  }
}
