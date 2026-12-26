/**
 * Mobile + password sign-in on Supabase Auth's own phone identity. Supabase keeps the number in
 * E.164 (+989xxxxxxxxx, returned without the "+"); the app stores and shows 09xxxxxxxxx.
 * Nothing here sends a code: during the test phase the project confirms phone sign-ups without SMS
 * (Supabase Auth "Confirm phone" off), and profiles.phone_verified_at stays empty until a real check.
 */
import { cleanMobile } from "@/lib/registration-rules";

/** 09xxxxxxxxx -> +989xxxxxxxxx (what Supabase Auth takes). */
export const toAuthPhone = (mobile: string) => `+98${mobile.slice(1)}`;

/** What Supabase Auth holds (989..., +989...) -> 09xxxxxxxxx, or null when it is not an Iranian mobile. */
export function fromAuthPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  return cleanMobile(phone.startsWith("+") ? phone : `+${phone}`);
}

/** Supabase Auth's English reasons for mobile sign-in and sign-up, in Persian. */
export function explainPhoneAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return "شماره موبایل یا رمز عبور درست نیست.";
  if (/already registered|already exists|phone_exists/i.test(message))
    return "با این شماره قبلاً حساب ساخته شده است. از بخش «ورود» وارد شوید.";
  if (
    /signups? (are )?(not allowed|disabled)|provider is disabled|unsupported phone provider/i.test(
      message,
    )
  )
    return "ثبت‌نام با موبایل در این محیط هنوز فعال نشده است.";
  if (/phone not confirmed/i.test(message))
    return "تنظیم تأیید اجباری موبایل در محیط آزمایش درست نیست؛ شماره نباید در این مرحله کد تأیید بخواهد.";
  if (/invalid api key|unauthorized_invalid_api_key/i.test(message))
    return "اتصال نسخه مرورگر به Supabase با کلید نامعتبر انجام شد. پیکربندی نسخه آزمایشی باید اصلاح شود.";
  if (/weak|password/i.test(message)) return "رمز عبور باید دست‌کم ۸ نویسه باشد.";
  if (/rate limit|too many/i.test(message)) return "تعداد تلاش زیاد بود. کمی بعد دوباره تلاش کنید.";
  if (/fetch|network/i.test(message))
    return "ارتباط برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.";
  return "انجام نشد. دوباره تلاش کنید.";
}
