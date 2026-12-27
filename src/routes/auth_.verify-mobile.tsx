import { useEffect, useState } from "react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AuthShell,
  CodeStep,
  MobileInput,
  PasswordInput,
  Problem,
} from "@/components/auth/AuthParts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { checkLegacySignIn, confirmMobileLink, startMobileLink } from "@/lib/account.functions";
import { checkNewPassword, explainNewPasswordError } from "@/lib/password-rules";
import { codeProblem, LEGACY_REFUSED } from "@/lib/otp-messages";
import { cleanMobile } from "@/lib/registration-rules";

export const Route = createFileRoute("/auth_/verify-mobile")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth/legacy" });
  },
  head: () => ({
    meta: [{ title: "تأیید موبایل | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: VerifyMobilePage,
});

type Stage = "phone" | "code" | "password";

/**
 * An older account (email / Google / Lovable) moves to a verified mobile: the number, its code, then
 * a password for mobile sign-in. Supabase Auth confirms the number on the same user id, so nothing
 * the account owns moves; a number already verified on another account is refused.
 */
export function VerifyMobilePage() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>("phone");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [wait, setWait] = useState(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const start = useServerFn(startMobileLink);
  const confirm = useServerFn(confirmMobileLink);
  const mobile = cleanMobile(phone);

  const check = useServerFn(checkLegacySignIn);
  const [blocked, setBlocked] = useState<string | null>(null);

  // A verified account has nothing to do here. Anything else must be an older account that has not
  // moved yet (server check; an OAuth sign-in lands here directly): otherwise it is signed out.
  useEffect(() => {
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return void navigate({ to: "/auth", replace: true });
      if (data.user.phone_confirmed_at && data.user.phone)
        return void navigate({ to: "/panel", search: { landing: 1 }, replace: true });
      const r = await check().catch(() => null);
      if (!r || !r.ok) {
        await supabase.auth.signOut({ scope: "local" });
        setBlocked(r ? LEGACY_REFUSED[r.reason] : "ارتباط برقرار نشد. دوباره تلاش کنید.");
      }
    });
  }, [navigate, check]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch {
      setMessage("ارتباط برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    if (!mobile) return setMessage("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
    const r = await start({ data: { phone: mobile } });
    if (!r.ok) {
      if (r.reason === "wait") setWait(r.seconds);
      return setMessage(codeProblem(r));
    }
    setWait(60);
    setStage("code");
  }

  return (
    <AuthShell
      title="تأیید شماره موبایل"
      lead="از این پس ورود فقط با موبایل است. شماره خودتان را تأیید کنید؛ حساب، سالن‌ها و سوابق شما تغییری نمی‌کند."
    >
      <Problem text={blocked} />
      {blocked && (
        <Link to="/auth" className="mt-4 block text-center text-sm font-bold text-primary">
          ورود با موبایل
        </Link>
      )}
      {!blocked && stage === "phone" && (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(sendCode);
          }}
        >
          <MobileInput value={phone} onChange={setPhone} />
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-bold">
            {busy ? "لطفاً صبر کنید…" : "ارسال کد"}
          </Button>
        </form>
      )}
      {!blocked && stage === "code" && mobile && (
        <CodeStep
          phone={mobile}
          busy={busy}
          wait={wait}
          onBack={() => setStage("phone")}
          onResend={() => void run(sendCode)}
          onSubmit={(code) =>
            void run(async () => {
              const r = await confirm({ data: { phone: mobile, code } });
              if (!r.ok) return setMessage(codeProblem(r));
              const { error } = await supabase.auth.setSession(r.session);
              if (error) return setMessage("نشست تازه ذخیره نشد. دوباره وارد شوید.");
              setStage("password");
            })
          }
        />
      )}
      {stage === "password" && (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const problem = checkNewPassword(password, repeat);
            if (problem) return setMessage(problem);
            void run(async () => {
              const { error } = await supabase.auth.updateUser({ password });
              if (error && !/different from the old/i.test(error.message))
                return setMessage(explainNewPasswordError(error.message));
              void navigate({ to: "/panel", search: { landing: 1 }, replace: true });
            });
          }}
        >
          <p className="text-sm leading-7">
            موبایل تأیید شد. رمز عبوری برای ورود با موبایل انتخاب کنید (می‌تواند همان رمز قبلی
            باشد).
          </p>
          <PasswordInput
            id="link-password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
          />
          <PasswordInput
            id="link-password-repeat"
            label="تکرار رمز عبور"
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
          />
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-bold">
            ذخیره و ورود به پنل
          </Button>
        </form>
      )}
      <Problem text={message} />
    </AuthShell>
  );
}
