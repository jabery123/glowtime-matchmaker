import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Phone } from "lucide-react";
import { toast } from "sonner";
import { nextStatuses, STATUS_LABEL, type BookingStatus } from "@/lib/booking-status";
import { isFeatureEnabled } from "@/lib/features";
import { clock, faNumber, jalaliLong, shiftDay, tehranToday, toman } from "@/lib/format";
import { getDayBookings, setBookingStatus } from "@/lib/panel.functions";
import { cn } from "@/lib/utils";

const bookingsQuery = (slug: string, day: string) =>
  queryOptions({
    queryKey: ["panel", "bookings", slug, day],
    queryFn: () => getDayBookings({ data: { slug, day } }),
  });

/** What the button that moves a visit to each status says. */
const ACTION_LABEL: Record<BookingStatus, string> = {
  confirmed: "ثبت",
  checked_in: "پذیرش مشتری",
  in_progress: "شروع کار",
  completed: "پایان کار",
  cancelled: "لغو نوبت",
  no_show: "مشتری نیامد",
};

export const Route = createFileRoute("/_authenticated/panel/$slug_/bookings")({
  validateSearch: (search): { day?: string } => {
    const day = search["day"];
    return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {};
  },
  loaderDeps: ({ search }) => ({ day: search.day }),
  loader: ({ context, params, deps }) =>
    context.queryClient.ensureQueryData(bookingsQuery(params.slug, deps.day ?? tehranToday())),
  head: () => ({
    meta: [
      { title: "نوبت‌های سالن | SalonOS" },
      { name: "description", content: "نوبت‌های روزانه سالن در SalonOS." },
      { property: "og:title", content: "نوبت‌های سالن | SalonOS" },
      { property: "og:description", content: "نوبت‌های روزانه سالن در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BookingsPage,
  errorComponent: BookingsError,
  notFoundComponent: () => <NoAccess />,
});

function BackLink() {
  return (
    <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
      <ChevronRight className="size-4" />
      پنل مدیریت
    </Link>
  );
}

function NoAccess() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-xl font-bold">به این سالن دسترسی ندارید</h1>
      <p className="text-sm leading-7 text-muted-foreground">
        این سالن وجود ندارد یا ایمیل شما مدیر آن نیست.
      </p>
      <BackLink />
    </main>
  );
}

function BookingsError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">نوبت‌ها باز نشد</h1>
      <button
        onClick={() => {
          void router.invalidate();
          reset();
        }}
        className="mt-6 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground"
      >
        تلاش دوباره
      </button>
    </main>
  );
}

function BookingsPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const today = tehranToday();
  const day = search.day ?? today;
  const { data } = useSuspenseQuery(bookingsQuery(slug, day));
  const queryClient = useQueryClient();
  const change = useServerFn(setBookingStatus);
  const mutation = useMutation({
    mutationFn: (input: { bookingId: string; status: BookingStatus }) =>
      change({ data: { slug, ...input } }),
    onSuccess: (result) => {
      if (result.ok) toast.success("ذخیره شد");
      else
        toast.error(
          result.reason === "forbidden" ? "این تغییر مجاز نیست" : "ذخیره نشد. دوباره تلاش کنید.",
        );
    },
    onError: () => toast.error("ذخیره نشد. دوباره تلاش کنید."),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["panel", "bookings", slug] }),
        queryClient.invalidateQueries({ queryKey: ["suggestions", slug] }),
      ]),
  });

  if (!data) return <NoAccess />;
  const active = data.bookings.filter((b) => b.status !== "cancelled" && b.status !== "no_show");
  const dayLink = "rounded-full border bg-card px-4 py-2 text-sm font-bold hover:border-primary";

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <BackLink />
      <h1 className="mt-4 text-2xl font-extrabold">نوبت‌های سالن</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      <Link
        to="/panel/$slug/walk-in"
        params={{ slug }}
        className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
      >
        ثبت نوبت حضوری یا تلفنی
      </Link>
      {isFeatureEnabled("crm") && (
        <Link
          to="/panel/$slug/customers"
          params={{ slug }}
          className="ms-2 mt-4 inline-flex rounded-full border bg-card px-4 py-2 text-sm font-bold hover:border-primary"
        >
          مشتریان سالن
        </Link>
      )}

      <nav
        className="mt-6 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"
        aria-label="انتخاب روز"
      >
        <Link to="." from={Route.fullPath} search={{ day: shiftDay(day, -1) }} className={dayLink}>
          روز قبل
        </Link>
        <p className="min-w-0 text-center font-bold">
          {jalaliLong(day)}
          {day === today && <span className="ms-1 text-sm text-primary">(امروز)</span>}
        </p>
        <Link to="." from={Route.fullPath} search={{ day: shiftDay(day, 1) }} className={dayLink}>
          روز بعد
        </Link>
      </nav>
      {day !== today && (
        <Link
          to="."
          from={Route.fullPath}
          search={{}}
          className="mt-3 inline-block text-sm font-bold text-primary"
        >
          برو به امروز
        </Link>
      )}

      {data.bookings.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-secondary p-6 text-sm text-muted-foreground">
          برای این روز نوبتی ثبت نشده است.
        </p>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted-foreground">
            {faNumber(active.length)} نوبت فعال، جمع{" "}
            {toman(active.reduce((sum, b) => sum + b.total, 0))}
          </p>
          <ul className="mt-3 grid gap-3">
            {data.bookings.map((b) => {
              const closed = b.status === "cancelled" || b.status === "no_show";
              return (
                <li
                  key={b.id}
                  data-testid="booking"
                  className={cn("rounded-2xl border bg-card p-5", closed && "opacity-60")}
                >
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <p className="text-xl font-extrabold">
                        {clock(b.start)} تا {clock(b.end)}
                      </p>
                      <p className="mt-1 truncate font-bold">{b.name}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground">
                      {STATUS_LABEL[b.status]}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <a
                      href={`tel:${b.phone}`}
                      dir="ltr"
                      className="inline-flex items-center gap-1 font-bold text-primary"
                    >
                      <Phone className="size-4" />
                      {b.phone}
                    </a>
                    <span>
                      کد پیگیری <span dir="ltr">{b.code}</span>
                    </span>
                    <span>{toman(b.total)}</span>
                  </div>
                  <ul className="mt-3 space-y-1.5 rounded-xl bg-muted p-3 text-sm">
                    {b.items.map((item) => (
                      <li
                        key={`${item.service}-${item.start}`}
                        className="grid grid-cols-[auto_minmax(0,1fr)] gap-3"
                      >
                        <span className="font-bold tabular-nums">
                          {clock(item.start)} تا {clock(item.end)}
                        </span>
                        <span className="min-w-0 truncate">
                          {item.service}
                          <span className="text-muted-foreground">، {item.specialist}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {nextStatuses(b.status).length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {nextStatuses(b.status).map((status) => {
                        const negative = status === "cancelled" || status === "no_show";
                        return (
                          <button
                            key={status}
                            type="button"
                            disabled={mutation.isPending}
                            onClick={() => {
                              if (
                                negative &&
                                !window.confirm(
                                  `«${ACTION_LABEL[status]}» برای ${b.name}؟ این کار برگشت ندارد.`,
                                )
                              )
                                return;
                              mutation.mutate({ bookingId: b.id, status });
                            }}
                            className={cn(
                              "rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50",
                              negative
                                ? "border text-destructive hover:border-destructive"
                                : "bg-primary text-primary-foreground",
                            )}
                          >
                            {ACTION_LABEL[status]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}
