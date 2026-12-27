import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { StatusBadge, inputClass } from "@/components/account/AccountParts";
import { faNumber, jalaliLong, tehranDayOf } from "@/lib/format";
import { SALON_STATUSES, STATUS_LABEL, type SalonStatus } from "@/lib/registration-rules";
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
        <Link to="/admin/fields" className="text-sm font-bold text-primary">
          فیلدهای ثبت‌نام
        </Link>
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
    </main>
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
