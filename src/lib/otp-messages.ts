/** Persian text for a refused code step (account.server results). */
export function codeProblem(r: { reason: string; seconds?: number; left?: number }): string {
  switch (r.reason) {
    case "wait":
      return `برای ارسال کد تازه ${(r.seconds ?? 60).toLocaleString("fa-IR")} ثانیه صبر کنید.`;
    case "wrong_code":
      return `کد درست نیست یا منقضی شده است. ${(r.left ?? 0).toLocaleString("fa-IR")} بار دیگر می‌توانید امتحان کنید.`;
    case "locked":
      return `به خاطر کدهای نادرست پشت‌سرهم، این شماره ${Math.ceil((r.seconds ?? 900) / 60).toLocaleString("fa-IR")} دقیقه قفل است.`;
    case "taken":
      return "این شماره قبلاً به حسابی وصل شده است. اگر حساب خودتان است، از «ورود» یا «فراموشی رمز» وارد شوید؛ وگرنه با پشتیبانی تماس بگیرید.";
    case "has_mobile":
      return "این حساب از قبل موبایل تأییدشده دارد.";
    case "not_legacy":
      return LEGACY_REFUSED.not_legacy;
    case "weak_password":
      return "رمز عبور قابل قبول نیست؛ دست‌کم ۸ نویسه و غیرتکراری انتخاب کنید.";
    default:
      return "انجام نشد. دوباره تلاش کنید.";
  }
}

/** Why an email / Google / Lovable sign-in may not continue to the mobile move. */
export const LEGACY_REFUSED = {
  moved: "این حساب قبلاً به موبایل منتقل شده است. از این پس فقط با شماره موبایل و رمز وارد شوید.",
  not_legacy:
    "ساخت حساب با ایمیل، گوگل یا Lovable ممکن نیست. با شماره موبایل حساب بسازید یا وارد شوید.",
} as const;
