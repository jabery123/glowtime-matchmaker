import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { requestPasswordReset } from "@/lib/password-actions";

export const Route = createFileRoute("/auth_/forgot")({
  head: () => ({
    meta: [{ title: "فراموشی رمز عبور | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: ForgotPasswordPage,
});

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  async function submit() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await requestPasswordReset(
        supabase.auth,
        email,
        `${window.location.origin}/auth/reset`,
      );
      setMessage({ error: !result.ok, text: result.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-10"
    >
      <p className="text-sm font-bold tracking-wide text-primary">SalonOS</p>
      <h1 className="mt-3 text-2xl font-extrabold">فراموشی رمز عبور</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        ایمیل حساب خود را وارد کنید تا لینک تعیین رمز جدید برایتان فرستاده شود.
      </p>
      <div className="mt-4 rounded-2xl bg-secondary p-4 text-sm leading-7">
        <p className="font-bold">با موبایل ثبت‌نام کرده‌اید؟</p>
        <p className="mt-1 text-muted-foreground">
          بازیابی رمز با پیامک هنوز فعال نیست. از پشتیبانی SalonOS بخواهید برای شماره شما رمز موقت
          بسازد؛ پس از ورود، آن را در «حساب من» به رمز دلخواه تغییر دهید.
        </p>
      </div>
      <form
        className="mt-8 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="forgot-email" className="text-sm font-bold">
          ایمیل
        </label>
        <input
          id="forgot-email"
          type="email"
          required
          dir="ltr"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border bg-background px-3 py-2 text-base"
        />
        <Button type="submit" disabled={busy} className="h-11 w-full rounded-full">
          {busy ? "در حال فرستادن…" : "فرستادن لینک"}
        </Button>
        {message && (
          <p
            role={message.error ? "alert" : "status"}
            className={
              message.error ? "text-sm text-destructive" : "text-sm leading-7 text-emerald-700"
            }
          >
            {message.text}
          </p>
        )}
      </form>
      <Link
        to="/auth"
        className="mt-8 text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        بازگشت به ورود
      </Link>
    </main>
  );
}
