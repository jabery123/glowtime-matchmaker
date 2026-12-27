import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { AuthShell, MobileInput, PasswordInput, Problem } from "@/components/auth/AuthParts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { confirmAdminSignIn } from "@/lib/account.functions";
import { explainPhoneAuthError, toAuthPhone } from "@/lib/phone-auth";
import { cleanMobile } from "@/lib/registration-rules";

export const Route = createFileRoute("/admin/login")({
  ssr: false,
  head: () => ({
    meta: [{ title: "ورود مدیر مرکزی | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminLoginPage,
});

/**
 * Central admin sign-in: its own entry, no sign-up. Mobile + password like everyone, then the server
 * checks platform_admins and records the sign-in; anyone else is signed out again here.
 */
export function AdminLoginPage() {
  const navigate = useNavigate();
  const check = useServerFn(confirmAdminSignIn);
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
      const { error } = await supabase.auth.signInWithPassword({
        phone: toAuthPhone(mobile),
        password,
      });
      if (error) return setMessage(explainPhoneAuthError(error.message));
      const r = await check().catch(() => ({ ok: false }));
      if (!r.ok) {
        await supabase.auth.signOut({ scope: "local" });
        return setMessage("این حساب دسترسی مدیر مرکزی ندارد.");
      }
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
