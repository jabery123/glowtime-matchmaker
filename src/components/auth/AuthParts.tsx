import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared pieces of the mobile sign-in pages (Orchid Glow, RTL, mobile first). */

export const field =
  "w-full min-w-0 rounded-2xl border bg-background px-4 py-3 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

export function AuthShell({
  title,
  lead,
  children,
  footer,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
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
          <h1 className="mt-6 text-3xl font-extrabold leading-tight">{title}</h1>
          <p className="mt-3 text-sm leading-7 text-white/80">{lead}</p>
        </div>
      </section>
      <div className="mx-auto -mt-16 max-w-md px-4 pb-12">
        <div className="card-elevated rounded-[2rem] p-5 sm:p-7">{children}</div>
        {footer}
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

export function MobileInput({
  value,
  onChange,
  id = "auth-phone",
  label = "شماره موبایل",
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
  label?: string;
}) {
  return (
    <>
      <label className="grid gap-1.5 text-sm font-bold" htmlFor={id}>
        {label}
      </label>
      <div className="-mt-2 flex items-center gap-2" dir="ltr">
        <span className="rounded-2xl border bg-secondary px-3 py-3 text-sm font-bold text-muted-foreground">
          +98
        </span>
        <input
          id={id}
          className={field}
          inputMode="tel"
          autoComplete="tel"
          placeholder="0912 345 6789"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </>
  );
}

export function PasswordInput({
  value,
  onChange,
  autoComplete,
  id,
  label = "رمز عبور",
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  id: string;
  label?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <label className="grid gap-1.5 text-sm font-bold" htmlFor={id}>
        {label}
      </label>
      <div className="relative -mt-2">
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
    </>
  );
}

/** Seconds left before a new code may be asked for (counts down once a second). */
function useCountdown(start: number) {
  const [left, setLeft] = useState(start);
  useEffect(() => setLeft(start), [start]);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return left;
}

/** The 6-digit code step: the number it went to, the code field, resend after the wait. */
export function CodeStep({
  phone,
  busy,
  wait,
  onSubmit,
  onResend,
  onBack,
}: {
  phone: string;
  busy: boolean;
  /** Seconds until "send again" is offered. */
  wait: number;
  onSubmit: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const left = useCountdown(wait);
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(code);
      }}
    >
      <p className="text-sm leading-7">
        کد ۶ رقمی به{" "}
        <span dir="ltr" className="font-bold">
          {phone}
        </span>{" "}
        پیامک شد.
      </p>
      <label className="grid gap-1.5 text-sm font-bold" htmlFor="auth-code">
        کد تأیید
      </label>
      <input
        id="auth-code"
        className={cn(field, "-mt-2 text-center text-2xl tracking-[0.5em]")}
        dir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={12}
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <Button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-full text-base font-bold"
      >
        {busy ? "لطفاً صبر کنید…" : "تأیید کد"}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="text-muted-foreground hover:underline">
          تغییر شماره
        </button>
        {left > 0 ? (
          <span className="text-muted-foreground">
            ارسال دوباره تا {left.toLocaleString("fa-IR")} ثانیه
          </span>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onResend}
            className="font-bold text-primary hover:underline"
          >
            ارسال دوباره کد
          </button>
        )}
      </div>
    </form>
  );
}

export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p
      role="alert"
      className="mt-4 rounded-2xl bg-destructive/10 px-4 py-3 text-sm leading-7 text-destructive"
    >
      {text}
    </p>
  );
}
