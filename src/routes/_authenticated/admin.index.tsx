import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { StatusBadge, inputClass } from "@/components/account/AccountParts";
import { faNumber, jalaliLong, tehranDayOf } from "@/lib/format";
import { setTemporaryPassword } from "@/lib/account.functions";
import {
  cleanMobile,
  SALON_STATUSES,
  STATUS_LABEL,
  type SalonStatus,
} from "@/lib/registration-rules";
import { getAdminOverview } from "@/lib/registration.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "مدیریت مرکزی | SalonOS" },
      { name: "description", content: "بررسی و مدیریت درخواست سالن‌ها." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHome,
});

const CARDS: { label: string; of: SalonStatus[] }[] = [
  { label: "کل سالن‌ها", of: [...SALON_STATUSES] },
  { label: "در انتظار بررسی", of: ["pending_review"] },
  { label: "فعال", of: ["approved"] },
  { label: "نیازمند تکمیل", of: ["needs_completion"] },
  { label: "ردشده یا تعلیق‌شده", of: ["rejected", "suspended"] },
];

function AdminHome() {
  const [status, setStatus] = useState<SalonStatus | null>("pending_review");
  const [search, setSearch] = useState("");
  const { data, isPending, isError } = useQuery({
    queryKey: ["admin", "overview", status, search],
    queryFn: () => getAdminOverview({ data: { status, search } }),
    placeholderData: keepPreviousData,
  });

  if (isError) return <Message text="بارگذاری نشد. صفحه را دوباره باز کنید." />;
  if (isPending) return <Message text="در حال بارگذاری…" />;
  if (data === null) return <Message text="این بخش فقط برای مدیر مرکزی SalonOS است." />;

  const count = (of: SalonStatus[]) => of.reduce((n, s) => n + (data.counts[s] ?? 0), 0);
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-10">
      <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        حساب من
      </Link>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">مدیریت مرکزی سالن‌ها</h1>
        <nav aria-label="ابزارهای مدیریت مرکزی" className="flex flex-wrap gap-3">
          <Link to="/admin/homepage" className="text-sm font-bold text-primary">
            مدیریت صفحه اصلی
          </Link>
          <Link to="/admin/fields" className="text-sm font-bold text-primary">
            فیلدهای ثبت‌نام
          </Link>
        </nav>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {CARDS.map((c) => (
          <div key={c.label} className="rounded-2xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className="mt-1 text-2xl font-extrabold">{faNumber(count(c.of))}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        {[null, ...SALON_STATUSES].map((s) => (
          <button
            key={s ?? "all"}
            onClick={() => setStatus(s)}
            className={cn(
              "rounded-full border px-3 py-1 text-sm font-bold",
              s === status && "border-primary bg-primary text-primary-foreground",
            )}
          >
            {s ? STATUS_LABEL[s] : "همه"}
          </button>
        ))}
      </div>
      <input
        className={cn(inputClass, "mt-4")}
        placeholder="جست‌وجوی نام، شهر یا نشانی"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {data.salons.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">سالنی با این فیلتر نیست.</p>
      ) : (
        <ul className="mt-6 grid gap-2">
          {data.salons.map((s) => (
            <li key={s.id}>
              <Link
                to="/admin/salons/$salonId"
                params={{ salonId: s.id }}
                className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 hover:border-primary"
              >
                <span className="min-w-0">
                  <span className="block truncate font-bold">{s.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {s.city || "شهر نامشخص"} · ثبت{" "}
                    <span>{jalaliLong(tehranDayOf(s.created_at))}</span> · آخرین تغییر{" "}
                    <span>{jalaliLong(tehranDayOf(s.updated_at))}</span>
                  </span>
                </span>
                <StatusBadge status={s.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <TemporaryPassword />
    </main>
  );
}

/** No SMS recovery yet: an admin gives a mobile account a one-time temporary password. */
function TemporaryPassword() {
  const setPassword = useServerFn(setTemporaryPassword);
  const [mobile, setMobile] = useState("");
  const [result, setResult] = useState<{ error: boolean; text: string } | null>(null);
  const run = useMutation({
    mutationFn: (phone: string) => setPassword({ data: { phone } }),
    onSuccess: (r) =>
      setResult(
        r.ok
          ? { error: false, text: r.password }
          : {
              error: true,
              text:
                r.reason === "not_found"
                  ? "حسابی که با این موبایل وارد شود پیدا نشد."
                  : r.reason === "forbidden"
                    ? "فقط مدیر پلتفرم این کار را می‌کند."
                    : "انجام نشد. دوباره تلاش کنید.",
            },
      ),
  });
  return (
    <section className="mt-10 rounded-2xl border bg-card p-5">
      <h2 className="font-bold">رمز موقت برای حساب موبایلی</h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">
        تا وقتی بازیابی با پیامک فعال نیست، برای کسی که رمزش را فراموش کرده رمز موقت بسازید و فقط به
        خود او بدهید. این کار در گزارش مدیریت ثبت می‌شود.
      </p>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = cleanMobile(mobile);
          if (!clean) return setResult({ error: true, text: "شماره موبایل درست نیست." });
          setResult(null);
          run.mutate(clean);
        }}
      >
        <input
          aria-label="موبایل حساب"
          dir="ltr"
          inputMode="tel"
          placeholder="09123456789"
          value={mobile}
          onChange={(e) => setMobile(e.target.value)}
          className={cn(inputClass, "max-w-xs")}
        />
        <button
          type="submit"
          disabled={run.isPending}
          className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40"
        >
          ساخت رمز موقت
        </button>
      </form>
      {result && (
        <p
          role={result.error ? "alert" : "status"}
          className={cn("mt-3 text-sm", result.error ? "text-destructive" : "font-bold")}
        >
          {result.error ? (
            result.text
          ) : (
            <>
              رمز موقت:{" "}
              <span dir="ltr" className="font-mono">
                {result.text}
              </span>
            </>
          )}
        </p>
      )}
    </section>
  );
}

function Message({ text }: { text: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <p className="font-bold">{text}</p>
      <Link to="/panel" className="text-sm font-bold text-primary">
        حساب من
      </Link>
    </main>
  );
}
