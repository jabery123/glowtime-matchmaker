import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { RESULT_ERROR, inputClass, primaryButton } from "@/components/account/AccountParts";
import { cleanMobile } from "@/lib/registration-rules";
import { createSalon } from "@/lib/registration.functions";

export const Route = createFileRoute("/_authenticated/panel/register")({
  head: () => ({
    meta: [
      { title: "ثبت سالن | SalonOS" },
      { name: "description", content: "ثبت سالن تازه در SalonOS." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RegisterSalon,
});

/** Step one: just enough to create the salon. Everything else is completed on the next page. */
function RegisterSalon() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useServerFn(createSalon);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerMobile, setOwnerMobile] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => create({ data: { name, city, ownerName, ownerMobile } }),
    onSuccess: (r) => {
      if (!r.ok) {
        setProblem(RESULT_ERROR[r.reason]);
        return;
      }
      void queryClient.invalidateQueries();
      void navigate({ to: "/panel/$slug/onboarding", params: { slug: r.slug } });
    },
    onError: () => setProblem(RESULT_ERROR.failed),
  });

  return (
    <main className="mx-auto min-h-screen max-w-md px-5 py-10">
      <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        حساب من
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold">ثبت سالن</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        با نام سالن شروع کنید. بقیه اطلاعات و مدارک را بعداً کامل می‌کنید و برای بررسی می‌فرستید.
        سالن تا تأیید مدیریت SalonOS برای مشتریان نمایش داده نمی‌شود.
      </p>
      <form
        className="mt-6 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) {
            setProblem("نام سالن را بنویسید.");
            return;
          }
          if (ownerMobile.trim() && !cleanMobile(ownerMobile)) {
            setProblem("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
            return;
          }
          setProblem(null);
          mutation.mutate();
        }}
      >
        <label className="grid gap-1 text-sm font-bold">
          نام سالن
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          شهر
          <input className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          نام مالک
          <input
            className={inputClass}
            value={ownerName}
            autoComplete="name"
            onChange={(e) => setOwnerName(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          موبایل مالک
          <input
            className={inputClass}
            dir="ltr"
            inputMode="tel"
            placeholder="09xxxxxxxxx"
            value={ownerMobile}
            onChange={(e) => setOwnerMobile(e.target.value)}
          />
        </label>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <button type="submit" disabled={mutation.isPending} className={primaryButton}>
          {mutation.isPending ? "در حال ثبت…" : "ثبت و ادامه"}
        </button>
      </form>
    </main>
  );
}
