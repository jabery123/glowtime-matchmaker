/** Supabase Auth's English reasons for email sign-in, in Persian. */
export function explainPasswordError(message: string): string {
  if (/invalid login credentials/i.test(message)) return "ایمیل یا رمز عبور درست نیست.";
  if (/email not confirmed/i.test(message))
    return "ایمیل شما هنوز تأیید نشده است. روی لینکی که به ایمیلتان فرستاده شد بزنید.";
  if (/already registered|already exists/i.test(message))
    return "با این ایمیل قبلاً حساب ساخته شده است. وارد شوید.";
  if (/password/i.test(message)) return "رمز عبور باید دست‌کم ۸ نویسه باشد.";
  if (/rate limit|too many/i.test(message)) return "تعداد تلاش زیاد بود. کمی بعد دوباره تلاش کنید.";
  return "انجام نشد. دوباره تلاش کنید.";
}
