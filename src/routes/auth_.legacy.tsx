import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { AuthShell, PasswordInput, Problem, field } from "@/components/auth/AuthParts";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { checkLegacySignIn } from "@/lib/account.functions";
import { LEGACY_REFUSED } from "@/lib/otp-messages";

export const Route = createFileRoute("/auth_/legacy")({
  ssr: false,
  head: () => ({
    meta: [{ title: "انتقال حساب قدیمی | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: LegacySignInPage,
});

/**
 * The one place older email / Google / Lovable accounts still sign in, and only to move to a verified
 * mobile on the same account (/auth/verify-mobile). Nothing else in the product accepts them until
 * they do; new accounts are mobile only.
 */
export function LegacySignInPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const check = useServerFn(checkLegacySignIn);
  const next = () => void navigate({ to: "/auth/verify-mobile", replace: true });

  async function withEmail() {
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error)
        return setMessage(
          /invalid login credentials/i.test(error.message)
            ? "ایمیل یا رمز عبور درست نیست. اگر حساب را به موبایل منتقل کرده‌اید، با موبایل وارد شوید."
            : "ورود انجام نشد. دوباره تلاش کنید.",
        );
      // Only an older account that has not moved yet continues (checked on the server).
      const r = await check().catch(() => null);
      if (!r || !r.ok) {
        await supabase.auth.signOut({ scope: "local" });
        return setMessage(r ? LEGACY_REFUSED[r.reason] : "ورود انجام نشد. دوباره تلاش کنید.");
      }
      next();
    } catch {
      setMessage("ارتباط برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function withProvider(provider: "google" | "lovable") {
    setBusy(true);
    setMessage(null);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: `${window.location.origin}/auth/verify-mobile`,
      });
      if (result.redirected) return;
      if (result.error) return setMessage("ورود انجام نشد. دوباره تلاش کنید.");
      next();
    } catch {
      setMessage("ورود انجام نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="انتقال حساب قدیمی به موبایل"
      lead="اگر قبلاً با ایمیل، گوگل یا Lovable حساب ساخته‌اید، یک بار با همان روش وارد شوید و شماره موبایل خود را با کد تأیید کنید. حساب، سالن‌ها، نقش‌ها و نوبت‌هایتان همان می‌ماند و از آن پس فقط با موبایل وارد می‌شوید."
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void withEmail();
        }}
      >
        <label className="grid gap-1.5 text-sm font-bold" htmlFor="legacy-email">
          ایمیل حساب قدیمی
        </label>
        <input
          id="legacy-email"
          type="email"
          dir="ltr"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`${field} -mt-2`}
        />
        <PasswordInput
          id="legacy-password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-bold">
          ورود و انتقال به موبایل
        </Button>
      </form>
      <div className="mt-4 grid gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void withProvider("google")}
          className="h-11 w-full rounded-full"
        >
          حساب قدیمی گوگل
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void withProvider("lovable")}
          className="h-11 w-full gap-[10px] rounded-full"
        >
          <LovableMark className="size-[18px]!" />
          حساب قدیمی Lovable
        </Button>
      </div>
      <Problem text={message} />
    </AuthShell>
  );
}
