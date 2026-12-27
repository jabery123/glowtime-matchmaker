import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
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
import { confirmMobileCode, startMobileRecovery } from "@/lib/account.functions";
import { completePasswordRecovery } from "@/lib/password-actions";
import { codeProblem } from "@/lib/otp-messages";
import { cleanMobile } from "@/lib/registration-rules";

export const Route = createFileRoute("/auth_/forgot")({
  // The recovery session lives in the browser only.
  ssr: false,
  head: () => ({
    meta: [{ title: "فراموشی رمز عبور | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: ForgotPasswordPage,
});

type Stage = "phone" | "code" | "password" | "done";

/**
 * Password recovery by mobile only: the number, the 6-digit code Supabase Auth sends to it, then a new
 * password. Setting it signs out every session (this one included); the user signs in again.
 */
export function ForgotPasswordPage() {
  const [stage, setStage] = useState<Stage>("phone");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [wait, setWait] = useState(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const start = useServerFn(startMobileRecovery);
  const confirm = useServerFn(confirmMobileCode);
  const mobile = cleanMobile(phone);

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
      title="بازیابی رمز عبور"
      lead="کد تأیید به شماره موبایل حساب فرستاده می‌شود؛ بعد رمز تازه را انتخاب می‌کنید."
    >
      {stage === "phone" && (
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
          <p className="text-xs leading-6 text-muted-foreground">
            اگر حسابی با این شماره باشد، کد برایش پیامک می‌شود.
          </p>
        </form>
      )}
      {stage === "code" && mobile && (
        <CodeStep
          phone={mobile}
          busy={busy}
          wait={wait}
          onBack={() => setStage("phone")}
          onResend={() => void run(sendCode)}
          onSubmit={(code) =>
            void run(async () => {
              const r = await confirm({ data: { phone: mobile, code, purpose: "recovery" } });
              if (!r.ok) return setMessage(codeProblem(r));
              const { error } = await supabase.auth.setSession(r.session);
              if (error) return setMessage("ورود موقت ممکن نشد. دوباره کد بگیرید.");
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
            void run(async () => {
              const r = await completePasswordRecovery(supabase.auth, password, repeat);
              if (!r.ok) return setMessage(r.message);
              setStage("done");
            });
          }}
        >
          <PasswordInput
            id="new-password"
            label="رمز جدید"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
          />
          <PasswordInput
            id="new-password-repeat"
            label="تکرار رمز جدید"
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
          />
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-bold">
            {busy ? "در حال ذخیره…" : "ذخیره رمز جدید"}
          </Button>
        </form>
      )}
      {stage === "done" && (
        <div role="status" className="grid gap-4 text-sm leading-7">
          <p className="font-bold">رمز عبور تغییر کرد و همه نشست‌های قبلی بسته شد.</p>
          <Link
            to="/auth"
            className="inline-flex h-12 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
          >
            ورود با رمز جدید
          </Link>
        </div>
      )}
      <Problem text={message} />
    </AuthShell>
  );
}
