import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthShell } from "@/components/auth/AuthParts";

export const Route = createFileRoute("/auth_/reset")({
  head: () => ({
    meta: [{ title: "تعیین رمز جدید | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: ResetPasswordPage,
});

/** Old email recovery links end here: recovery is by mobile code only. */
export function ResetPasswordPage() {
  return (
    <AuthShell
      title="بازیابی رمز با موبایل"
      lead="لینک‌های ایمیلی بازیابی دیگر استفاده نمی‌شوند. رمز را با کد پیامکی به موبایل حساب عوض کنید."
    >
      <Link
        to="/auth/forgot"
        className="inline-flex h-12 w-full items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
      >
        بازیابی رمز با موبایل
      </Link>
    </AuthShell>
  );
}
