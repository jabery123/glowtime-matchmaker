import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { completePasswordRecovery } from "@/lib/password-actions";
import { MIN_PASSWORD_LENGTH, isRecoverySession, readRecoveryLink } from "@/lib/password-rules";

export const Route = createFileRoute("/auth_/reset")({
  // The recovery link's token arrives in the address bar and the session lives in the browser.
  ssr: false,
  head: () => ({
    meta: [{ title: "تعیین رمز جدید | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: ResetPasswordPage,
});

type Stage = "checking" | "ready" | "expired" | "invalid" | "done";

export function ResetPasswordPage() {
  // Read the link before Supabase consumes it and clears the address bar.
  const [link] = useState(() =>
    typeof window === "undefined" ? "none" : readRecoveryLink(window.location.href),
  );
  const [stage, setStage] = useState<Stage>(() =>
    link === "expired" ? "expired" : link === "invalid" ? "invalid" : "checking",
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (link === "expired" || link === "invalid") return;
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && event === "PASSWORD_RECOVERY" && session) setStage("ready");
    });
    // Only a session that came from a recovery link may set a password without the current one.
    void supabase.auth
      .getSession()
      .then(({ data: s }) => {
        if (!active) return;
        // A session alone is not proof of a recovery link: a normal signed-in session
        // must never be allowed to set a password without the current password.
        // Proof is Supabase's PASSWORD_RECOVERY event, or a session whose token says it was
        // issued by a recovery link (the event can fire before this page subscribes).
        const fromLink =
          link === "recovery" &&
          isRecoverySession(s.session?.access_token, Math.floor(Date.now() / 1000));
        setStage((prev) => (prev === "checking" ? (fromLink ? "ready" : "invalid") : prev));
      })
      .catch(() => {
        if (active) setStage((prev) => (prev === "checking" ? "invalid" : prev));
      });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [link]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const result = await completePasswordRecovery(supabase.auth, password, confirm);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPassword("");
      setConfirm("");
      setStage("done");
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
      <h1 className="mt-3 text-2xl font-extrabold">تعیین رمز جدید</h1>

      {stage === "checking" && (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          در حال بررسی لینک…
        </p>
      )}

      {(stage === "expired" || stage === "invalid") && (
        <div role="alert" className="mt-6 rounded-2xl bg-secondary p-4 text-sm leading-7">
          <p className="font-bold text-destructive">
            {stage === "expired" ? "این لینک منقضی شده است" : "این لینک معتبر نیست"}
          </p>
          <p className="mt-1">
            {stage === "expired"
              ? "لینک‌های بازیابی فقط یک بار و برای مدت کوتاهی کار می‌کنند. لینک تازه بگیرید."
              : "این صفحه فقط با لینکی که به ایمیلتان فرستاده شده باز می‌شود و هر لینک یک بار کار می‌کند. لینک تازه بگیرید."}
          </p>
          <Link to="/auth/forgot" className="mt-3 inline-block font-bold text-primary">
            درخواست لینک تازه
          </Link>
        </div>
      )}

      {stage === "ready" && (
        <form
          className="mt-8 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="reset-password" className="text-sm font-bold">
            رمز عبور جدید
          </label>
          <input
            id="reset-password"
            type="password"
            required
            dir="ltr"
            autoComplete="new-password"
            placeholder={`دست‌کم ${MIN_PASSWORD_LENGTH.toLocaleString("fa-IR")} نویسه`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border bg-background px-3 py-2 text-base"
          />
          <label htmlFor="reset-confirm" className="text-sm font-bold">
            تکرار رمز عبور جدید
          </label>
          <input
            id="reset-confirm"
            type="password"
            required
            dir="ltr"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full rounded-xl border bg-background px-3 py-2 text-base"
          />
          <Button type="submit" disabled={busy} className="h-11 w-full rounded-full">
            {busy ? "در حال ذخیره…" : "ذخیره رمز جدید"}
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      )}

      {stage === "done" && (
        <div role="status" className="mt-6 rounded-2xl bg-secondary p-4 text-sm leading-7">
          <p className="font-bold text-emerald-700">رمز عبور شما تغییر کرد</p>
          <p className="mt-1">
            برای امنیت، از همه دستگاه‌ها خارج شدید. اکنون با رمز جدید وارد شوید.
          </p>
          <Link
            to="/auth"
            replace
            className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
          >
            ورود با رمز جدید
          </Link>
        </div>
      )}

      {stage !== "done" && (
        <Link
          to="/auth"
          className="mt-8 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          بازگشت به ورود
        </Link>
      )}
    </main>
  );
}
