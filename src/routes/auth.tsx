import { useEffect, useState } from "react";
import { Eye, EyeOff, Mail, Smartphone } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { explainPasswordError } from "@/lib/auth-messages";
import { updateMyProfile } from "@/lib/registration.functions";
import { explainPhoneAuthError, toAuthPhone } from "@/lib/phone-auth";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { cleanMobile, cleanPersonName } from "@/lib/registration-rules";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/auth")({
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

function GoogleLogo() {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className="size-[18px]!"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

const SESSION_NOT_KEPT =
  "حساب شما تأیید شد ولی ورود در این صفحه ذخیره نشد. نشانی سایت را در یک برگه تازه مرورگر باز کنید و از همان‌جا وارد شوید.";

/** Turns the sign-in helper's English reason into a Persian explanation with a next step. */
function explainSignInError(message: string): string {
  if (/blocked/i.test(message))
    return "مرورگر اجازه باز شدن پنجره ورود را نداد. باز شدن پنجره را برای این سایت مجاز کنید و دوباره تلاش کنید.";
  if (/cancel/i.test(message))
    return "پنجره ورود پیش از رسیدن نتیجه بسته شد. دوباره تلاش کنید؛ اگر باز هم همین شد، نشانی سایت را در یک برگه تازه مرورگر باز کنید و از همان‌جا وارد شوید.";
  if (/timed out/i.test(message)) return "پاسخی از پنجره ورود نرسید. دوباره تلاش کنید.";
  return "دوباره تلاش کنید؛ اگر باز هم نشد، نشانی سایت را در یک برگه تازه مرورگر باز کنید و از همان‌جا وارد شوید.";
}

const field =
  "w-full min-w-0 rounded-2xl border bg-background px-4 py-3 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

function PasswordInput({
  value,
  onChange,
  autoComplete,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  id: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={shown ? "text" : "password"}
        required
        dir="ltr"
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(field, "pl-12")}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? "پنهان کردن رمز" : "نمایش رمز"}
        className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground"
      >
        {shown ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </div>
  );
}

/**
 * Mobile + password: the main way in. Sign-up creates the account at once (no code is sent during
 * the test phase), saves the name and number to the profile as unverified, and opens the panel.
 */
function PhoneForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    const mobile = cleanMobile(phone);
    if (!mobile) return setMessage("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
    if (password.length < MIN_PASSWORD_LENGTH)
      return setMessage(
        `رمز عبور باید دست‌کم ${MIN_PASSWORD_LENGTH.toLocaleString("fa-IR")} نویسه باشد.`,
      );
    const fullName = mode === "signUp" ? cleanPersonName(name) : null;
    if (mode === "signUp" && !fullName) return setMessage("نام و نام خانوادگی را کامل بنویسید.");
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "signIn") {
        const { error } = await supabase.auth.signInWithPassword({
          phone: toAuthPhone(mobile),
          password,
        });
        if (error) return setMessage(explainPhoneAuthError(error.message));
        return onDone();
      }
      const { data, error } = await supabase.auth.signUp({
        phone: toAuthPhone(mobile),
        password,
        options: { data: { full_name: fullName } },
      });
      if (error) return setMessage(explainPhoneAuthError(error.message));
      if (!data.session)
        return setMessage(
          "حساب ساخته شد ولی ورود خودکار در این محیط فعال نیست. از بخش «ورود» وارد شوید.",
        );
      // The profile keeps the name and the same number (unverified until a real check).
      const saved = await updateMyProfile({
        data: { fullName: fullName ?? "", phone: mobile },
      }).catch(() => null);
      if (!saved?.ok) {
        console.error("[auth] profile not saved after sign-up", saved);
        return setMessage(
          "حساب ساخته شد، اما ذخیره نام و موبایل در پروفایل کامل نشد. به بخش «ورود» بروید و با همین شماره وارد شوید؛ سپس اطلاعات حساب را تکمیل کنید.",
        );
      }
      onDone();
    } catch (error) {
      setMessage(explainPhoneAuthError(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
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
      {mode === "signUp" && (
        <label className="grid gap-1.5 text-sm font-bold">
          نام و نام خانوادگی
          <input
            className={field}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <label className="grid gap-1.5 text-sm font-bold" htmlFor="auth-phone">
        شماره موبایل
      </label>
      <div className="-mt-2 flex items-center gap-2" dir="ltr">
        <span className="rounded-2xl border bg-secondary px-3 py-3 text-sm font-bold text-muted-foreground">
          +98
        </span>
        <input
          id="auth-phone"
          className={field}
          inputMode="tel"
          autoComplete="tel"
          placeholder="0912 345 6789"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>
      <label className="grid gap-1.5 text-sm font-bold" htmlFor="auth-password">
        رمز عبور
      </label>
      <div className="-mt-2">
        <PasswordInput
          id="auth-password"
          value={password}
          onChange={setPassword}
          autoComplete={mode === "signIn" ? "current-password" : "new-password"}
        />
      </div>
      <Button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-full text-base font-bold"
      >
        {busy ? "لطفاً صبر کنید…" : mode === "signIn" ? "ورود" : "ساخت حساب و ورود"}
      </Button>
      {mode === "signUp" && (
        <p className="text-xs leading-6 text-muted-foreground">
          حساب بلافاصله ساخته می‌شود و کدی فرستاده نمی‌شود. شماره شما تا تأیید واقعی «تأییدنشده»
          می‌ماند.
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
      {message && (
        <p
          role="alert"
          className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm leading-7 text-destructive"
        >
          {message}
        </p>
      )}
    </form>
  );
}

/** Older accounts made with an email keep signing in with it (no new email sign-ups). */
function EmailForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return setMessage(explainPasswordError(error.message));
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        type="email"
        required
        dir="ltr"
        autoComplete="email"
        placeholder="ایمیل"
        aria-label="ایمیل"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className={field}
      />
      <PasswordInput
        id="email-password"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      <Button
        type="submit"
        variant="outline"
        disabled={busy}
        className="h-11 w-full rounded-full font-bold"
      >
        ورود با ایمیل
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </form>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; detail: string } | null>(null);
  const done = () => void navigate({ to: "/panel", search: { landing: 1 }, replace: true });

  // Already signed in (or just back from the provider): go straight to the panel.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/panel", search: { landing: 1 }, replace: true });
    });
  }, [navigate]);

  async function signIn(provider: "google" | "lovable") {
    setBusy(true);
    setProblem(null);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: `${window.location.origin}/auth`,
      });
      if (result.redirected) return;
      if (result.error) {
        console.error("[auth] sign-in failed", result.error);
        setProblem({
          text: explainSignInError(result.error.message),
          detail: result.error.message,
        });
        return;
      }
      // The provider accepted the account; make sure this page really holds the session.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        console.error("[auth] sign-in returned no session");
        setProblem({ text: SESSION_NOT_KEPT, detail: "no session after sign-in" });
        return;
      }
      done();
    } catch (error) {
      console.error("[auth] sign-in threw", error);
      const detail = error instanceof Error ? error.message : String(error);
      setProblem({ text: explainSignInError(detail), detail });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-orchid-soft">
      <section className="bg-orchid-glow px-6 pb-24 pt-12 text-white">
        <div className="mx-auto max-w-md">
          <p className="inline-flex items-center gap-2 text-sm font-extrabold tracking-wide">
            <span className="inline-flex size-8 items-center justify-center rounded-xl bg-white/15">
              S
            </span>
            SalonOS
          </p>
          <h1 className="mt-6 text-3xl font-extrabold leading-tight">زیبایی، بدون صف و تماس</h1>
          <p className="mt-3 text-sm leading-7 text-white/80">
            با شماره موبایل وارد شوید: نوبت بگیرید، سالن خود را اداره کنید یا برنامه کاری‌تان را
            ببینید.
          </p>
        </div>
      </section>
      <div className="mx-auto -mt-16 max-w-md px-4 pb-12">
        <div className="card-elevated rounded-[2rem] p-5 sm:p-7">
          <p className="mb-4 flex items-center gap-2 text-sm font-bold text-muted-foreground">
            <Smartphone className="size-4 text-primary" />
            ورود و ثبت‌نام با موبایل
          </p>
          <PhoneForm onDone={done} />
        </div>

        <details className="card-elevated mt-4 rounded-3xl p-5">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold">
            <Mail className="size-4 text-primary" />
            حساب قدیمی با ایمیل یا گوگل دارید؟
          </summary>
          <p className="mt-3 text-xs leading-6 text-muted-foreground">
            با همان روش قبلی وارد شوید؛ بعد در «حساب من» موبایل را اضافه کنید تا دفعه بعد با موبایل
            وارد شوید. حساب، سالن‌ها و نوبت‌هایتان سر جایش می‌ماند.
          </p>
          <div className="mt-4">
            <EmailForm onDone={done} />
          </div>
          <div className="mt-3 grid gap-3">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void signIn("google")}
              className="h-11 w-full gap-[10px] rounded-full border border-[#747775] bg-white px-3 text-sm font-medium text-[#1F1F1F] shadow-none hover:bg-[#F2F2F2]"
            >
              <GoogleLogo />
              ادامه با گوگل
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void signIn("lovable")}
              className="h-11 w-full gap-[10px] rounded-full px-3 text-sm font-medium shadow-none"
            >
              <LovableMark className="size-[18px]!" />
              ادامه با Lovable
            </Button>
          </div>
          {problem && (
            <div role="alert" className="mt-4 rounded-2xl bg-secondary p-4 text-sm leading-7">
              <p className="font-bold text-destructive">ورود انجام نشد</p>
              <p className="mt-1">{problem.text}</p>
              <p dir="ltr" className="mt-2 text-left text-xs text-muted-foreground">
                {problem.detail}
              </p>
            </div>
          )}
        </details>

        <Link
          to="/"
          className="mt-6 inline-block text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          بازگشت به فهرست سالن‌ها
        </Link>
      </div>
    </main>
  );
}
