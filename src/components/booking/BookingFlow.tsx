import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, CheckCircle2, Clock, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createBooking, findSuggestions, type getCatalog } from "@/lib/booking.functions";
import { createMyBooking } from "@/lib/registration.functions";
import { useBookingAccount } from "./useBookingAccount";
import { clock, jalaliLong, jalaliParts, minutesText, normalizePhone, toman } from "@/lib/format";
import type { PublicSuggestion } from "@/lib/public-plan";
import { cn } from "@/lib/utils";

type Catalog = NonNullable<Awaited<ReturnType<typeof getCatalog>>>;
type Period = "any" | "morning" | "afternoon" | "evening";

const PERIODS: { value: Period; label: string }[] = [
  { value: "any", label: "هر ساعتی" },
  { value: "morning", label: "صبح" },
  { value: "afternoon", label: "ظهر" },
  { value: "evening", label: "عصر" },
];
const TAGS = { soonest: "زودترین", cheapest: "ارزان‌ترین", shortest: "کوتاه‌ترین حضور" } as const;
const FAILURES = {
  taken: "این زمان همین حالا گرفته شد. پیشنهادها به‌روز شد؛ زمان دیگری انتخاب کنید.",
  invalid: "این زمان دیگر قابل رزرو نیست. زمان دیگری انتخاب کنید.",
  failed: "ثبت نوبت انجام نشد. دوباره تلاش کنید.",
  overlap:
    "شما در همین بازه نوبت فعال دیگری دارید. زمان دیگری انتخاب کنید یا نوبت قبلی را لغو کنید.",
  profile: "برای رزرو با حساب، نام و شماره موبایل خود را در حساب کامل کنید.",
  account: "اطلاعات حساب شما بارگذاری نشد. «تلاش دوباره» را بزنید؛ تا آن زمان نوبت ثبت نمی‌شود.",
} as const;

const chip = (active: boolean) =>
  cn(
    "shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
    active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary",
  );

const planKey = (p: PublicSuggestion) =>
  `${p.day}|${p.items.map((i) => `${i.serviceId}:${i.specialistId}:${i.start}`).join(",")}`;

export function BookingFlow({ catalog }: { catalog: Catalog }) {
  const slug = catalog.salon.slug;
  const showDurations = catalog.salon.showDurations;
  // serviceId -> chosen specialist (null = no preference)
  const [chosen, setChosen] = useState<Record<string, string | null>>({});
  const [day, setDay] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("any");
  const [selected, setSelected] = useState<PublicSuggestion | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; plan: PublicSuggestion } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const queryClient = useQueryClient();
  const search = useServerFn(findSuggestions);
  const book = useServerFn(createBooking);
  const bookMine = useServerFn(createMyBooking);
  // Signed-in customers book from their account (name and mobile from their profile); others as guests.
  const account = useBookingAccount(ready);

  const serviceName = useMemo(
    () => new Map(catalog.services.map((s) => [s.id, s.name])),
    [catalog],
  );
  const specialistName = useMemo(
    () => new Map(catalog.specialists.map((s) => [s.id, s.name])),
    [catalog],
  );
  const wanted = useMemo(
    () => Object.entries(chosen).map(([serviceId, specialistId]) => ({ serviceId, specialistId })),
    [chosen],
  );

  const suggestions = useQuery({
    queryKey: ["suggestions", slug, wanted, day, period],
    queryFn: () => search({ data: { slug, wanted, day, period } }),
    enabled: wanted.length > 0,
    placeholderData: keepPreviousData,
  });

  const booking = useMutation({
    mutationFn: (plan: PublicSuggestion) => {
      const items = plan.items.map((i) => ({
        serviceId: i.serviceId,
        specialistId: i.specialistId,
        start: i.start,
      }));
      if (account.mode === "account") return bookMine({ data: { slug, day: plan.day, items } });
      // Only a visitor known to be signed out books as a guest.
      if (account.mode !== "guest") throw new Error("account not loaded");
      return book({ data: { slug, day: plan.day, items, name, phone } });
    },
    onSuccess: async (result, plan) => {
      await queryClient.invalidateQueries({ queryKey: ["suggestions", slug] });
      if (result.ok) {
        setDone({ code: result.code, plan });
        setSelected(null);
      } else {
        setFormError(FAILURES[result.reason]);
        if (result.reason === "taken" || result.reason === "invalid") setSelected(null);
      }
    },
    onError: () => setFormError(FAILURES.failed),
  });

  const toggleService = (serviceId: string) => {
    setSelected(null);
    setConfirming(false);
    setFormError(null);
    setChosen((prev) => {
      if (serviceId in prev) {
        const { [serviceId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [serviceId]: null };
    });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || account.mode === "loading") return;
    if (account.mode === "error") return setFormError(FAILURES.account);
    if (account.mode === "account") {
      if (account.gaps.length > 0) return setFormError(FAILURES.profile);
      setFormError(null);
      setConfirming(true);
      return;
    }
    if (name.trim().length < 2) return setFormError("نام خود را وارد کنید.");
    if (!/^09\d{9}$/.test(normalizePhone(phone)))
      return setFormError("شماره موبایل را درست وارد کنید، مثل ۰۹۱۲۳۴۵۶۷۸۹.");
    setFormError(null);
    setConfirming(true);
  };

  if (done) {
    return (
      <section className="mt-6 rounded-3xl border bg-card p-6 text-center">
        <CheckCircle2 className="mx-auto size-12 text-primary" />
        <h2 className="mt-3 text-xl font-extrabold">نوبت شما ثبت شد</h2>
        <p className="mt-2 text-sm text-muted-foreground">کد پیگیری</p>
        <p className="mt-1 text-3xl font-extrabold tracking-widest text-primary" dir="ltr">
          {done.code}
        </p>
        <p className="mt-4 font-bold">
          {jalaliLong(done.plan.day)}، ساعت {clock(done.plan.start)}
        </p>
        <PlanItems
          plan={done.plan}
          serviceName={serviceName}
          specialistName={specialistName}
          showTimes={showDurations}
        />
        <p className="mt-4 font-bold">جمع: {toman(done.plan.total)}</p>
        {account.mode === "account" && (
          <Link to="/bookings" className="mt-4 block text-sm font-bold text-primary">
            نوبت‌های من
          </Link>
        )}
        <Button
          className="mt-6 rounded-full"
          variant="outline"
          onClick={() => {
            setDone(null);
            setChosen({});
          }}
        >
          رزرو نوبت دیگر
        </Button>
      </section>
    );
  }

  return (
    <div className="mt-6 space-y-8" data-testid="booking-flow" data-ready={ready}>
      <section>
        <StepTitle number="۱" title="خدمات را انتخاب کنید" />
        <div className="mt-4 space-y-5">
          {catalog.lines.map((line) => (
            <div key={line.id}>
              <h3 className="text-sm font-bold text-muted-foreground">{line.name}</h3>
              <ul className="mt-2 space-y-2">
                {catalog.services
                  .filter((s) => s.lineId === line.id)
                  .map((service) => {
                    const offers = catalog.offers.filter((o) => o.serviceId === service.id);
                    if (offers.length === 0) return null;
                    const active = service.id in chosen;
                    const picked = chosen[service.id] ?? null;
                    const minPrice = Math.min(...offers.map((o) => o.price));
                    return (
                      <li
                        key={service.id}
                        className={cn(
                          "rounded-2xl border bg-card transition-colors",
                          active && "border-primary",
                        )}
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleService(service.id)}
                          className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4 text-start"
                        >
                          <span
                            className={cn(
                              "flex size-6 items-center justify-center rounded-full border",
                              active && "border-primary bg-primary text-primary-foreground",
                            )}
                          >
                            {active && <Check className="size-4" />}
                          </span>
                          <span className="truncate font-bold">{service.name}</span>
                          <span className="text-sm text-muted-foreground">
                            {offers.length > 1 ? "از " : ""}
                            {toman(minPrice)}
                          </span>
                        </button>
                        {active && (
                          <div className="border-t px-4 py-3">
                            <p className="text-xs text-muted-foreground">متخصص</p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button
                                type="button"
                                aria-pressed={picked === null}
                                className={chip(picked === null)}
                                onClick={() => {
                                  setSelected(null);
                                  setChosen((prev) => ({ ...prev, [service.id]: null }));
                                }}
                              >
                                فرقی ندارد
                              </button>
                              {offers.map((offer) => (
                                <button
                                  key={offer.specialistId}
                                  type="button"
                                  aria-pressed={picked === offer.specialistId}
                                  className={cn(chip(picked === offer.specialistId), "text-start")}
                                  onClick={() => {
                                    setSelected(null);
                                    setChosen((prev) => ({
                                      ...prev,
                                      [service.id]: offer.specialistId,
                                    }));
                                  }}
                                >
                                  {specialistName.get(offer.specialistId)}
                                  <span className="ms-2 text-xs opacity-80">
                                    {offer.duration !== null && `${minutesText(offer.duration)}، `}
                                    {toman(offer.price)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section>
        <StepTitle number="۲" title="چه زمانی؟" />
        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2">
          <button
            type="button"
            aria-pressed={day === null}
            className={chip(day === null)}
            onClick={() => setDay(null)}
          >
            زودترین زمان
          </button>
          {catalog.days.map((d) => {
            const parts = jalaliParts(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={day === d}
                className={chip(day === d)}
                onClick={() => setDay(d)}
              >
                {parts.weekday} {parts.day} {parts.month}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={period === p.value}
              className={chip(period === p.value)}
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section aria-live="polite">
        <StepTitle number="۳" title="پیشنهادهای ما" />
        {formError && !selected && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
          >
            {formError}
          </p>
        )}
        {wanted.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-secondary p-5 text-sm text-muted-foreground">
            با انتخاب خدمات، بهترین زمان‌ها همین‌جا نمایش داده می‌شود.
          </p>
        ) : suggestions.isPending ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> در حال یافتن بهترین زمان‌ها
          </p>
        ) : suggestions.isError ? (
          <p
            role="alert"
            className="mt-4 rounded-2xl bg-destructive/10 p-5 text-sm text-destructive"
          >
            پیشنهادها دریافت نشد. دوباره تلاش کنید.
          </p>
        ) : suggestions.data.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-secondary p-5 text-sm text-muted-foreground">
            برای این انتخاب زمان خالی پیدا نشد. روز یا بازه دیگری را امتحان کنید، یا متخصص را روی
            «فرقی ندارد» بگذارید.
          </p>
        ) : (
          <ul className={cn("mt-4 space-y-3", suggestions.isFetching && "opacity-60")}>
            {suggestions.data.map((plan) => {
              const isSelected = selected !== null && planKey(selected) === planKey(plan);
              return (
                <li
                  key={planKey(plan)}
                  data-testid="suggestion"
                  className={cn(
                    "rounded-2xl border bg-card p-4",
                    isSelected && "border-primary ring-2 ring-primary/20",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {plan.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground"
                      >
                        {TAGS[tag]}
                      </span>
                    ))}
                    <span className="text-sm text-muted-foreground">{jalaliLong(plan.day)}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                    <div className="min-w-0">
                      <p className="text-2xl font-extrabold">
                        {showDurations && plan.end !== null
                          ? `${clock(plan.start)} تا ${clock(plan.end)}`
                          : `ساعت ${clock(plan.start)}`}
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                        <Clock className="size-4 shrink-0" />
                        {showDurations && plan.end !== null
                          ? `حضور ${minutesText(plan.end - plan.start)}`
                          : "مدت حضور و زمان پایان به ترکیب خدمات بستگی دارد."}
                      </p>
                    </div>
                    <p className="shrink-0 font-bold">{toman(plan.total)}</p>
                  </div>
                  <PlanItems
                    plan={plan}
                    serviceName={serviceName}
                    specialistName={specialistName}
                    showTimes={showDurations}
                  />
                  {isSelected ? (
                    <form onSubmit={submit} className="mt-4 space-y-3 border-t pt-4" noValidate>
                      {account.mode === "error" ? (
                        <AccountError onRetry={account.retry} />
                      ) : account.mode === "account" ? (
                        <AccountNotice account={account} />
                      ) : (
                        <>
                          <div className="space-y-1">
                            <Label htmlFor="customer-name">نام و نام خانوادگی</Label>
                            <Input
                              id="customer-name"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              autoComplete="name"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="customer-phone">شماره موبایل</Label>
                            <Input
                              id="customer-phone"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              inputMode="tel"
                              autoComplete="tel"
                              dir="ltr"
                              placeholder="09123456789"
                            />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            رزرو مهمان؛ برای دیدن و لغو نوبت‌ها در حساب خود،{" "}
                            <Link
                              to="/auth"
                              className="font-bold text-primary underline-offset-4 hover:underline"
                            >
                              وارد شوید
                            </Link>
                            .
                          </p>
                        </>
                      )}
                      {formError && (
                        <p role="alert" className="text-sm text-destructive">
                          {formError}
                        </p>
                      )}
                      <Button
                        type="submit"
                        className="w-full rounded-full"
                        disabled={
                          booking.isPending ||
                          account.mode === "loading" ||
                          account.mode === "error"
                        }
                      >
                        {booking.isPending && <Loader2 className="size-4 animate-spin" />}
                        ثبت نوبت
                      </Button>
                      {confirming && (
                        <div
                          role="dialog"
                          aria-modal="true"
                          aria-labelledby="confirm-booking-title"
                          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 sm:items-center"
                        >
                          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border bg-card p-5 text-start shadow-xl">
                            <h3 id="confirm-booking-title" className="text-lg font-extrabold">
                              تأیید نهایی نوبت
                            </h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {catalog.salon.name} · {jalaliLong(selected.day)}
                            </p>

                            <ul className="mt-3 space-y-2 rounded-xl bg-muted p-3 text-sm">
                              {selected.items.map((item) => (
                                <li
                                  key={item.serviceId + "-" + item.start}
                                  className="flex items-start justify-between gap-3"
                                >
                                  <span className="font-bold tabular-nums">
                                    {clock(item.start)}
                                    {showDurations && item.end !== null
                                      ? ` تا ${clock(item.end)}`
                                      : ""}
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block truncate">
                                      {serviceName.get(item.serviceId)}
                                    </span>
                                    <span className="block text-xs text-muted-foreground">
                                      {chosen[item.serviceId] === null ? "فرقی ندارد — " : ""}
                                      {specialistName.get(item.specialistId)}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-xs font-bold">
                                    {toman(item.price)}
                                  </span>
                                </li>
                              ))}
                            </ul>

                            <dl className="mt-3 space-y-1 text-sm">
                              {showDurations && (
                                <div className="flex items-center justify-between">
                                  <dt className="text-muted-foreground">مدت کل مراجعه</dt>
                                  <dd className="font-bold">
                                    {minutesText(
                                      selected.items.reduce(
                                        (max, item) => Math.max(max, item.end ?? item.start),
                                        selected.start,
                                      ) - selected.start,
                                    )}
                                  </dd>
                                </div>
                              )}
                              <div className="flex items-center justify-between">
                                <dt className="text-muted-foreground">مجموع</dt>
                                <dd className="font-bold">{toman(selected.total)}</dd>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <dt className="text-muted-foreground">مهلت لغو از حساب</dt>
                                <dd className="text-end font-bold">
                                  {catalog.salon.customerCancelMinBefore === 0
                                    ? "تا زمان شروع نوبت"
                                    : `${minutesText(catalog.salon.customerCancelMinBefore)} پیش از شروع`}
                                </dd>
                              </div>
                              {account.mode === "account" ? (
                                <>
                                  <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">مشتری</dt>
                                    <dd className="font-bold">{account.fullName}</dd>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">موبایل</dt>
                                    <dd className="font-bold" dir="ltr">
                                      {normalizePhone(account.phone ?? "")}
                                    </dd>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">نام</dt>
                                    <dd className="font-bold">{name}</dd>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">موبایل</dt>
                                    <dd className="font-bold" dir="ltr">
                                      {normalizePhone(phone)}
                                    </dd>
                                  </div>
                                </>
                              )}
                            </dl>

                            <p className="mt-3 text-xs leading-6 text-muted-foreground">
                              تا وقتی «تأیید و ثبت نوبت» را نزنید، نوبتی ثبت نمی‌شود.
                              {account.mode === "guest" &&
                                " برای لغو یا تغییر رزرو مهمان با سالن هماهنگ کنید."}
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
                    </form>
                  ) : (
                    <Button
                      className="mt-4 w-full rounded-full"
                      variant="secondary"
                      onClick={() => {
                        setFormError(null);
                        setSelected(plan);
                      }}
                    >
                      انتخاب این زمان
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function AccountError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl bg-secondary p-3 text-sm leading-7">
      <p className="font-bold text-destructive">اطلاعات حساب شما بارگذاری نشد</p>
      <p>تا بارگذاری حساب، نوبت ثبت نمی‌شود تا به‌اشتباه بدون حساب ثبت نشود.</p>
      <Button type="button" variant="outline" className="mt-2 rounded-full" onClick={onRetry}>
        تلاش دوباره
      </Button>
    </div>
  );
}

function AccountNotice({
  account,
}: {
  account: Extract<ReturnType<typeof useBookingAccount>, { mode: "account" }>;
}) {
  if (account.gaps.length > 0)
    return (
      <p role="note" className="rounded-xl bg-secondary p-3 text-sm leading-7">
        برای رزرو با حساب، نام و شماره موبایل خود را کامل کنید.{" "}
        <Link to="/panel" className="font-bold text-primary">
          تکمیل حساب
        </Link>
      </p>
    );
  return (
    <p className="rounded-xl bg-secondary p-3 text-sm leading-7">
      رزرو با حساب شما: <span className="font-bold">{account.fullName}</span> ·{" "}
      <span dir="ltr">{account.phone}</span>
    </p>
  );
}

function StepTitle({ number, title }: { number: string; title: string }) {
  return (
    <h2 className="flex items-center gap-3 text-lg font-extrabold">
      <span className="flex size-8 items-center justify-center rounded-full bg-accent text-sm text-accent-foreground">
        {number}
      </span>
      {title}
    </h2>
  );
}

function PlanItems({
  plan,
  serviceName,
  specialistName,
  showTimes,
}: {
  plan: PublicSuggestion;
  serviceName: Map<string, string>;
  specialistName: Map<string, string>;
  /** False when the salon keeps service durations private. */
  showTimes: boolean;
}) {
  const parallel = plan.parallel;
  return (
    <div className="mt-3 text-start">
      {parallel && (
        <p className="mb-2 flex items-center gap-1 text-xs font-bold text-primary">
          <Users className="size-4" /> بخشی از خدمات هم‌زمان انجام می‌شود
        </p>
      )}
      <ul className="space-y-1.5 rounded-xl bg-muted p-3 text-sm">
        {plan.items.map((item) => (
          <li
            key={`${item.serviceId}-${item.start}`}
            className={cn("grid gap-3", showTimes && "grid-cols-[auto_minmax(0,1fr)]")}
          >
            {showTimes && item.end !== null && (
              <span className="font-bold tabular-nums">
                {clock(item.start)} تا {clock(item.end)}
              </span>
            )}
            <span className="min-w-0 truncate">
              {serviceName.get(item.serviceId)}
              <span className="text-muted-foreground">
                ، {specialistName.get(item.specialistId)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
