import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { AuthShell, MobileInput, PasswordInput, Problem } from "@/components/auth/AuthParts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { signInAsAdmin } from "@/lib/account.functions";
import { faNumber } from "@/lib/format";
import { cleanMobile } from "@/lib/registration-rules";

export const Route = createFileRoute("/admin/login")({
  ssr: false,
  head: () => ({
    meta: [{ title: "ورود مدیر مرکزی | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminLoginPage,
});

/**
 * Central admin sign-in: its own entry, no sign-up. The password is checked on the server, then
 * platform_admins; every outcome is audited and only an admin gets a session in this browser.
 */
export function AdminLoginPage() {
  const navigate = useNavigate();
  const signIn = useServerFn(signInAsAdmin);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    const mobile = cleanMobile(phone);
    if (!mobile) return setMessage("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
    setBusy(true);
    setMessage(null);
    try {
      const r = await signIn({ data: { phone: mobile, password } }).catch(() => null);
      if (!r) return setMessage("ورود انجام نشد. اتصال را بررسی و دوباره امتحان کنید.");
      if (!r.ok) {
        return setMessage(
          r.reason === "not_admin"
            ? "این حساب دسترسی مدیر مرکزی ندارد."
            : r.reason === "locked"
              ? `ورود این شماره به دلیل تلاش‌های ناموفق تا ${faNumber(Math.ceil(r.seconds / 60))} دقیقه بسته است.`
              : r.reason === "invalid"
                ? "شماره موبایل یا رمز عبور درست نیست."
                : "ورود انجام نشد. کمی بعد دوباره امتحان کنید.",
        );
      }
      const { error } = await supabase.auth.setSession(r.session);
      if (error) return setMessage("ورود انجام نشد. کمی بعد دوباره امتحان کنید.");
      void navigate({ to: "/admin", replace: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="ورود مدیر مرکزی"
      lead="فقط حساب‌های موبایلی که دسترسی مدیر مرکزی دارند. این ورود ثبت می‌شود."
    >
      <p className="mb-4 flex items-center gap-2 text-sm font-bold text-muted-foreground">
        <ShieldCheck className="size-4 text-primary" />
        مدیریت پلتفرم
      </p>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <MobileInput value={phone} onChange={setPhone} />
        <PasswordInput
          id="admin-password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-bold">
          {busy ? "لطفاً صبر کنید…" : "ورود"}
        </Button>
      </form>
      <Problem text={message} />
    </AuthShell>
  );
}
