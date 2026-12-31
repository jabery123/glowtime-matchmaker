import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createDeskBooking, findSuggestions, getCatalog } from "@/lib/booking.functions";
import { clock, jalaliLong, minutesText, normalizePhone, toman } from "@/lib/format";
import type { PublicSuggestion } from "@/lib/public-plan";
import { cn } from "@/lib/utils";

type Catalog = NonNullable<Awaited<ReturnType<typeof getCatalog>>>;

const catalogQuery = (slug: string) =>
  queryOptions({
    queryKey: ["desk", "catalog", slug],
    queryFn: () => getCatalog({ data: { slug } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/walk-in")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(catalogQuery(params.slug)),
  head: () => ({
    meta: [{ title: "ثبت نوبت حضوری | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: WalkInPage,
});

const FALLBACK_FAILURE = "ثبت نوبت انجام نشد. دوباره تلاش کنید.";

const FAILURES: Record<string, string> = {
  taken: "این زمان همین حالا گرفته شد. زمان دیگری انتخاب کنید.",
  invalid: "این زمان دیگر قابل رزرو نیست. زمان دیگری انتخاب کنید.",
  forbidden: "ثبت نوبت برای این سالن مجاز نیست.",
  failed: FALLBACK_FAILURE,
};

function WalkInPage() {
  const { slug } = Route.useParams();
  const { data: catalog } = useSuspenseQuery(catalogQuery(slug));
  const queryClient = useQueryClient();
  const search = useServerFn(findSuggestions);
  const desk = useServerFn(createDeskBooking);

  const [chosen, setChosen] = useState<Record<string, string | null>>({});
  const [day, setDay] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [selected, setSelected] = useState<PublicSuggestion | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; plan: PublicSuggestion } | null>(null);

  const serviceName = useMemo(
    () => new Map((catalog?.services ?? []).map((s) => [s.id, s.name])),
    [catalog],
  );
  const specialistName = useMemo(
    () => new Map((catalog?.specialists ?? []).map((s) => [s.id, s.name])),
    [catalog],
  );
  const wanted = useMemo(
    () => Object.entries(chosen).map(([serviceId, specialistId]) => ({ serviceId, specialistId })),
    [chosen],
  );

  const suggestions = useQuery({
    queryKey: ["desk", "suggestions", slug, wanted, day],
    queryFn: () => search({ data: { slug, wanted, day, period: "any" } }),
    enabled: wanted.length > 0,
  });
  const plans = (suggestions.data ?? []) as PublicSuggestion[];

  const booking = useMutation({
    mutationFn: (plan: PublicSuggestion) =>
      desk({
        data: {
          slug,
          day: plan.day,
          items: plan.items.map((i) => ({
            serviceId: i.serviceId,
            specialistId: i.specialistId,
            start: i.start,
          })),
          name,
          phone,
        },
      }),
    onSuccess: async (result, plan) => {
      await queryClient.invalidateQueries({ queryKey: ["desk", "suggestions", slug] });
      if (result.ok) {
        setDone({ code: result.code, plan });
        setSelected(null);
        setChosen({});
        setName("");
        setPhone("");
      } else {
        setError(FAILURES[result.reason] ?? FALLBACK_FAILURE);
        setSelected(null);
      }
    },
    onError: () => setError(FALLBACK_FAILURE),
  });

  const toggle = (serviceId: string) => {
    setSelected(null);
    setConfirming(false);
    setError(null);
    setChosen((prev) => {
      if (serviceId in prev) {
        const { [serviceId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [serviceId]: null };
    });
  };

  const submit = () => {
    if (!selected) return;
    if (name.trim().length < 2) return setError("نام مشتری را وارد کنید.");
    if (!/^09\d{9}$/.test(normalizePhone(phone)))
      return setError("شماره موبایل را درست وارد کنید، مثل ۰۹۱۲۳۴۵۶۷۸۹.");
    setError(null);
    setConfirming(true);
  };

  if (!catalog) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
        <h1 className="text-xl font-bold">به این سالن دسترسی ندارید</h1>
        <Link to="/panel" className="text-sm font-bold text-primary">
          پنل مدیریت
        </Link>
      </main>
    );
  }

  if (done) {
    return (
      <main className="mx-auto max-w-md px-5 py-10 text-center">
        <CheckCircle2 className="mx-auto size-12 text-primary" />
        <h1 className="mt-3 text-xl font-extrabold">نوبت ثبت شد</h1>
        <p className="mt-2 text-sm text-muted-foreground">کد پیگیری</p>
        <p className="mt-1 text-2xl font-extrabold tracking-widest" dir="ltr">
          {done.code}
        </p>
        <p className="mt-3 text-sm">{jalaliLong(done.plan.day)}</p>
        <div className="mt-6 grid gap-2">
          <Link
            to="/panel/$slug/bookings"
            params={{ slug }}
            className="rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
          >
            نوبت‌های امروز
          </Link>
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={() => setDone(null)}
          >
            ثبت نوبت دیگر
          </Button>
        </div>
      </main>
    );
  }

  const specialistsFor = (serviceId: string) =>
    catalog.specialists.filter((s) =>
      catalog.offers.some((o) => o.serviceId === serviceId && o.specialistId === s.id),
    );

  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <Link
        to="/panel/$slug/bookings"
        params={{ slug }}
        className="inline-flex items-center gap-1 text-sm font-bold text-primary"
      >
        <ChevronRight className="size-4" />
        نوبت‌های سالن
      </Link>

      <h1 className="mt-3 text-2xl font-extrabold">ثبت نوبت حضوری یا تلفنی</h1>
      <p className="mt-1 text-sm text-muted-foreground">{catalog.salon.name}</p>

      <section className="mt-6 grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="desk-name">نام مشتری</Label>
          <Input
            id="desk-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="desk-phone">شماره موبایل</Label>
          <Input
            id="desk-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            dir="ltr"
            placeholder="09123456789"
          />
        </div>
      </section>

      <h2 className="mt-6 text-lg font-extrabold">خدمات</h2>
      <div className="mt-2 space-y-2">
        {catalog.services.map((service) => {
          const isChosen = service.id in chosen;
          return (
            <div key={service.id} className="rounded-2xl border bg-card p-3">
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={isChosen}
                  onChange={() => toggle(service.id)}
                  className="size-4 accent-[var(--color-primary)]"
                />
                <span className="min-w-0 flex-1 truncate font-bold">{service.name}</span>
              </label>
              {isChosen && (
                <select
                  value={chosen[service.id] ?? ""}
                  onChange={(e) => {
                    setSelected(null);
                    setConfirming(false);
                    setChosen((prev) => ({
                      ...prev,
                      [service.id]: e.target.value === "" ? null : e.target.value,
                    }));
                  }}
                  className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-sm"
                >
                  <option value="">فرقی ندارد</option>
                  {specialistsFor(service.id).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>

      <h2 className="mt-6 text-lg font-extrabold">روز</h2>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
        {catalog.days.slice(0, 14).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => {
              setDay(d);
              setSelected(null);
            }}
            className={cn(
              "shrink-0 rounded-full border px-4 py-2 text-sm font-medium",
              day === d ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {jalaliLong(d)}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <h2 className="mt-6 text-lg font-extrabold">زمان‌های قابل رزرو</h2>
      {wanted.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">اول خدمات را انتخاب کنید.</p>
      ) : suggestions.isPending ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> در حال جست‌وجوی زمان…
        </p>
      ) : plans.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          برای این انتخاب زمان آزادی پیدا نشد. روز یا متخصص را تغییر دهید.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {plans.slice(0, 8).map((plan) => {
            const key = plan.day + "|" + plan.start;
            const isSelected =
              selected !== null && selected.day === plan.day && selected.start === plan.start;
            return (
              <li key={key} className="rounded-2xl border bg-card p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold tabular-nums">
                      {jalaliLong(plan.day)} · {clock(plan.start)}
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {plan.items
                        .map(
                          (i) =>
                            serviceName.get(i.serviceId) +
                            " — " +
                            specialistName.get(i.specialistId),
                        )
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-sm font-bold">{toman(plan.total)}</p>
                    <Button
                      type="button"
                      variant={isSelected ? "default" : "secondary"}
                      className="mt-1 rounded-full px-3 py-1 text-xs"
                      onClick={() => {
                        setSelected(plan);
                        setError(null);
                      }}
                    >
                      {isSelected ? "انتخاب شد" : "انتخاب"}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <div className="mt-6 rounded-2xl border bg-card p-4">
          <p className="font-bold">خلاصه نوبت</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {jalaliLong(selected.day)} · {clock(selected.start)}
            {selected.end !== null && " تا " + clock(selected.end)}
            {selected.end !== null && " · " + minutesText(selected.end - selected.start)}
          </p>
          <p className="mt-1 text-sm">
            {name || "نام مشتری"} · <span dir="ltr">{normalizePhone(phone)}</span>
          </p>
          <p className="mt-1 text-sm font-bold">{toman(selected.total)}</p>
          <Button type="button" className="mt-3 w-full rounded-full" onClick={submit}>
            تأیید نهایی
          </Button>
        </div>
      )}

      {confirming && selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="desk-confirm-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 sm:items-center"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border bg-card p-5 shadow-xl">
            <h3 id="desk-confirm-title" className="text-lg font-extrabold">
              تأیید نهایی نوبت
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {catalog.salon.name} · {jalaliLong(selected.day)}
            </p>
            <ul className="mt-3 space-y-1.5 rounded-xl bg-muted p-3 text-sm">
              {selected.items.map((item) => (
                <li
                  key={item.serviceId + "-" + item.start}
                  className="flex items-start justify-between gap-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate">
                      {serviceName.get(item.serviceId)} —{" "}
                      {chosen[item.serviceId] === null ? "فرقی ندارد — " : ""}
                      {specialistName.get(item.specialistId)}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {clock(item.start)}
                      {item.end !== null ? ` تا ${clock(item.end)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold">{toman(item.price)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              {name} · <span dir="ltr">{normalizePhone(phone)}</span>
            </p>
            {selected.end !== null && (
              <p className="mt-1 text-sm text-muted-foreground">
                مدت کل: {minutesText(selected.end - selected.start)}
              </p>
            )}
            <p className="mt-1 text-sm text-muted-foreground">
              مهلت لغو از حساب:{" "}
              {catalog.salon.customerCancelMinBefore === 0
                ? "تا زمان شروع نوبت"
                : `${minutesText(catalog.salon.customerCancelMinBefore)} پیش از شروع`}
            </p>
            <p className="mt-1 text-sm font-bold">مجموع: {toman(selected.total)}</p>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              تا وقتی «تأیید و ثبت نوبت» را نزنید، نوبتی ثبت نمی‌شود.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => setConfirming(false)}
              >
                بازگشت و اصلاح
              </Button>
              <Button
                type="button"
                className="rounded-full"
                disabled={booking.isPending}
                onClick={() => {
                  setConfirming(false);
                  booking.mutate(selected);
                }}
              >
                {booking.isPending && <Loader2 className="size-4 animate-spin" />}
                تأیید و ثبت نوبت
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
