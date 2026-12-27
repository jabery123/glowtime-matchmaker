import { useEffect, useState } from "react";
import { History, Smartphone } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
import { confirmMobileCode, startMobileSignUp } from "@/lib/account.functions";
import { explainPhoneAuthError, toAuthPhone } from "@/lib/phone-auth";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { codeProblem } from "@/lib/otp-messages";
import { cleanMobile } from "@/lib/registration-rules";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { next?: "salon-register" } =>
    search["next"] === "salon-register" ? { next: "salon-register" } : {},
  head: () => ({
    meta: [
      { title: "ورود و ثبت‌نام | SalonOS" },
      { name: "description", content: "ورود و ثبت‌نام مشتریان، سالن‌ها و متخصصان در SalonOS." },
      { property: "og:title", content: "ورود و ثبت‌نام | SalonOS" },
      {
        property: "og:description",
        content: "ورود و ثبت‌نام مشتریان، سالن‌ها و متخصصان در SalonOS.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

/**
 * Mobile + password is the only way in. Sign-up: number and password, then the 6-digit code Supabase
 * Auth sends; the account exists but cannot sign in until the code is verified. Sign-in refuses a
 * number that was never verified (Supabase Auth: "phone not confirmed").
 */
function PhoneForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [step, setStep] = useState<"details" | "code">("details");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);
  const [message, setMessage] = useState<string | null>(null);
  const signUp = useServerFn(startMobileSignUp);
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
    if (!mobile) return;
    const r = await signUp({ data: { phone: mobile, password, fullName: "" } });
    if (!r.ok) {
      if (r.reason === "wait") setWait(r.seconds);
      return setMessage(codeProblem(r));
    }
    setWait(60);
    setStep("code");
  }

  function submit() {
    if (!mobile) return setMessage("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
    if (password.length < MIN_PASSWORD_LENGTH)
      return setMessage(
        `رمز عبور باید دست‌کم ${MIN_PASSWORD_LENGTH.toLocaleString("fa-IR")} نویسه باشد.`,
      );
    void run(async () => {
      if (mode === "signUp") return sendCode();
      const { error } = await supabase.auth.signInWithPassword({
        phone: toAuthPhone(mobile),
        password,
      });
      if (error) return setMessage(explainPhoneAuthError(error.message));
      onDone();
    });
  }

  function verify(code: string) {
    if (!mobile) return;
    void run(async () => {
      const r = await confirm({ data: { phone: mobile, code, purpose: "signup" } });
      if (!r.ok) return setMessage(codeProblem(r));
      const { error } = await supabase.auth.setSession(r.session);
      if (error) return setMessage(explainPhoneAuthError(error.message));
      onDone();
    });
  }

  if (step === "code" && mobile)
    return (
      <>
        <CodeStep
          phone={mobile}
          busy={busy}
          wait={wait}
          onSubmit={verify}
          onResend={() => void run(sendCode)}
          onBack={() => {
            setStep("details");
            setMessage(null);
          }}
        />
        <Problem text={message} />
      </>
    );

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div
        role="tablist"
        className="grid grid-cols-2 rounded-full bg-secondary p-1 text-sm font-bold"
      >
        {(["signIn", "signUp"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={m === mode}
            onClick={() => {
              setMode(m);
              setMessage(null);
            }}
            className={cn(
              "rounded-full py-2.5 transition",
              m === mode ? "bg-card text-primary shadow-sm" : "text-muted-foreground",
            )}
          >
            {m === "signIn" ? "ورود" : "ساخت حساب"}
          </button>
        ))}
      </div>
      <MobileInput value={phone} onChange={setPhone} />
      <PasswordInput
        id="auth-password"
        value={password}
        onChange={setPassword}
        autoComplete={mode === "signIn" ? "current-password" : "new-password"}
      />
      <Button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-full text-base font-bold"
      >
        {busy ? "لطفاً صبر کنید…" : mode === "signIn" ? "ورود" : "دریافت کد تأیید"}
      </Button>
      {mode === "signUp" && (
        <p className="text-xs leading-6 text-muted-foreground">
          یک کد ۶ رقمی به این شماره پیامک می‌شود. حساب فقط پس از تأیید کد فعال می‌شود؛ یک حساب برای
          همه نقش‌ها و سالن‌ها کافی است.
        </p>
      )}
      {mode === "signIn" && (
        <Link
          to="/auth/forgot"
          className="justify-self-start text-sm text-primary underline-offset-4 hover:underline"
        >
          رمز عبور را فراموش کرده‌اید؟
        </Link>
      )}
      <Problem text={message} />
    </form>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const next =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("next") === "salon-register"
      ? "salon-register"
      : undefined;
  const done = () =>
    void navigate(
      next === "salon-register"
        ? { to: "/panel/register", replace: true }
        : { to: "/panel", search: { landing: 1 }, replace: true },
    );

  // Already signed in: go straight on (the panel sends an unverified older account to verify).
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return;
      if (next === "salon-register") {
        void navigate({ to: "/panel/register", replace: true });
      } else {
        void navigate({ to: "/panel", search: { landing: 1 }, replace: true });
      }
    });
  }, [navigate, next]);

  return (
    <AuthShell
      title="زیبایی، بدون صف و تماس"
      lead="با شماره موبایل وارد شوید: نوبت بگیرید، سالن خود را اداره کنید یا برنامه کاری‌تان را ببینید."
      footer={
        <Link
          to="/auth/legacy"
          className="card-elevated mt-4 flex items-center gap-2 rounded-3xl p-5 text-sm font-bold"
        >
          <History className="size-4 text-primary" />
          حساب قدیمی با ایمیل یا گوگل دارید؟ انتقال به موبایل
        </Link>
      }
    >
      <p className="mb-4 flex items-center gap-2 text-sm font-bold text-muted-foreground">
        <Smartphone className="size-4 text-primary" />
        ورود و ثبت‌نام با موبایل
      </p>
      <PhoneForm onDone={done} />
    </AuthShell>
  );
}
