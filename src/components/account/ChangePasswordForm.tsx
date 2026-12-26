import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { inputClass, primaryButton } from "@/components/account/AccountParts";
import { supabase } from "@/integrations/supabase/client";
import { changePassword } from "@/lib/password-actions";
import { toAuthPhone } from "@/lib/phone-auth";
import { cn } from "@/lib/utils";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";

/** Account settings: change the password of a signed-in user (current password required). */
export function ChangePasswordForm({
  email,
  phone,
  className = "mt-8 bg-card",
}: {
  /** Outer spacing and background; the default fits a page section of its own. */
  className?: string;
  email: string | null;
  /** The sign-in mobile (09xxxxxxxxx); preferred over the email when the account has both. */
  phone: string | null;
}) {
  // Google / Lovable accounts may have no password yet; they set one through the email link.
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        const providers = (data.user?.app_metadata?.providers as string[] | undefined) ?? [];
        const identities = data.user?.identities?.map((i) => i.provider) ?? [];
        setHasPassword(
          providers.includes("email") ||
            providers.includes("phone") ||
            identities.includes("email") ||
            identities.includes("phone") ||
            providers.length === 0,
        );
      })
      .catch(() => active && setHasPassword(true));
    return () => {
      active = false;
    };
  }, []);

  async function submit() {
    setBusy(true);
    setMessage(null);
    try {
      const login = phone ? { phone: toAuthPhone(phone) } : email ? { email } : null;
      if (!login) return;
      const result = await changePassword(supabase.auth, login, current, password, confirm);
      setMessage({ error: !result.ok, text: result.message });
      if (result.ok) {
        setCurrent("");
        setPassword("");
        setConfirm("");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cn("rounded-2xl border p-5", className)}>
      <h2 className="font-bold">تغییر رمز عبور</h2>
      {hasPassword === false ? (
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          شما با گوگل یا Lovable وارد می‌شوید و رمز عبوری برای این حساب ندارید. برای ساختن رمز، از{" "}
          <Link to="/auth/forgot" className="font-bold text-primary">
            فراموشی رمز عبور
          </Link>{" "}
          لینک بگیرید.
        </p>
      ) : (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="change-current" className="text-sm font-bold">
            رمز فعلی
          </label>
          <input
            id="change-current"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className={inputClass}
          />
          <label htmlFor="change-new" className="text-sm font-bold">
            رمز جدید
          </label>
          <input
            id="change-new"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            placeholder={`دست‌کم ${MIN_PASSWORD_LENGTH.toLocaleString("fa-IR")} نویسه`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
          <label htmlFor="change-confirm" className="text-sm font-bold">
            تکرار رمز جدید
          </label>
          <input
            id="change-confirm"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={inputClass}
          />
          <div>
            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? "در حال ذخیره…" : "تغییر رمز"}
            </button>
          </div>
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
          <Link
            to="/auth/forgot"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            رمز فعلی را فراموش کرده‌اید؟
          </Link>
        </form>
      )}
    </section>
  );
}
