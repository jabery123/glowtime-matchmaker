import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "ورود مدیران سالن | SalonOS" },
      { name: "description", content: "ورود مدیران سالن به پنل مدیریت SalonOS." },
      { property: "og:title", content: "ورود مدیران سالن | SalonOS" },
      { property: "og:description", content: "ورود مدیران سالن به پنل مدیریت SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function GoogleLogo() {
  return (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="size-[18px]!">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Already signed in (or just back from the provider): go straight to the panel.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/panel", replace: true });
    });
  }, [navigate]);

  async function signIn(provider: "google" | "lovable") {
    setBusy(true);
    setFailed(false);
    const result = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: `${window.location.origin}/auth`,
    });
    if (result.redirected) return;
    setBusy(false);
    if (result.error) {
      setFailed(true);
      return;
    }
    void navigate({ to: "/panel", replace: true });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-10">
      <p className="text-sm font-bold tracking-wide text-primary">SalonOS</p>
      <h1 className="mt-3 text-2xl font-extrabold">ورود مدیران سالن</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        با همان ایمیلی وارد شوید که برای مدیریت سالن شما ثبت شده است.
      </p>
      <div className="mt-8 grid gap-3">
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
      {failed && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          ورود انجام نشد. دوباره تلاش کنید.
        </p>
      )}
      <Link to="/" className="mt-8 text-sm text-muted-foreground underline-offset-4 hover:underline">
        بازگشت به فهرست سالن‌ها
      </Link>
    </main>
  );
}
