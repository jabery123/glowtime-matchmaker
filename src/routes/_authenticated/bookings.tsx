import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { getHomeSalons } from "@/lib/home-data";
import { toast } from "sonner";
import { outlineButton } from "@/components/account/AccountParts";
import { clock, jalaliLong, minutesText, toman } from "@/lib/format";
import { cancelBooking, getMyBookings } from "@/lib/registration.functions";
import type { MyBooking } from "@/lib/registration.server";
import { BOOKING_STATUS_LABEL, splitBookings } from "@/lib/customer-bookings";

const salonDirectoryQuery = queryOptions({
  queryKey: ["salon-directory"],
  queryFn: () => getHomeSalons(),
});

const myBookingsQuery = queryOptions({
  queryKey: ["account", "bookings"],
  queryFn: () => getMyBookings(),
});

export const Route = createFileRoute("/_authenticated/bookings")({
  validateSearch: (search: Record<string, unknown>): { new?: 1 } =>
    search["new"] === 1 || search["new"] === "1" ? { new: 1 } : {},
  loaderDeps: ({ search }) => ({ newBooking: search.new === 1 }),
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(myBookingsQuery);
    if (deps.newBooking) await context.queryClient.ensureQueryData(salonDirectoryQuery);
  },
  head: () => ({
    meta: [
      { title: "نوبت‌های من | SalonOS" },
      { name: "description", content: "نوبت‌های آینده و گذشته شما در SalonOS." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyBookingsPage,
});

const CANCEL_MESSAGE = {
  cancelled: "نوبت لغو شد",
  too_late: "مهلت لغو این نوبت طبق قانون سالن گذشته است.",
  not_cancellable: "این نوبت دیگر قابل لغو نیست.",
  not_found: "این نوبت پیدا نشد.",
  failed: "لغو انجام نشد. دوباره تلاش کنید.",
} as const;

function MyBookingsPage() {
  const { new: newBooking } = Route.useSearch();
  const { data } = useSuspenseQuery(myBookingsQuery);
  if (newBooking === 1) return <SalonDirectory />;
  const { upcoming, past } = splitBookings(data);
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        حساب من
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold">نوبت‌های من</h1>
      <h2 className="mt-8 font-bold">نوبت‌های آینده</h2>
      {upcoming.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-secondary p-5 text-sm leading-7">
          نوبت آینده‌ای ندارید.{" "}
          <Link to="/bookings" search={{ new: 1 }} className="font-bold text-primary">
            رزرو نوبت
          </Link>
        </p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {upcoming.map((b) => (
            <BookingCard key={b.id} booking={b} />
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <>
          <h2 className="mt-10 font-bold">نوبت‌های گذشته و لغوشده</h2>
          <ul className="mt-3 grid gap-3">
            {past.map((b) => (
              <BookingCard key={b.id} booking={b} />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

function SalonDirectory() {
  const { salons, services } = useSuspenseQuery(salonDirectoryQuery).data;
  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 py-8">
      <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        حساب من
      </Link>
      <header className="mt-5 max-w-2xl">
        <p className="text-sm font-bold text-primary">رزرو تازه</p>
        <h1 className="mt-2 text-2xl font-extrabold">ابتدا سالن را انتخاب کنید</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          با انتخاب هر سالن، وارد صفحه همان مجموعه می‌شوید و می‌توانید خدمت، متخصص و زمان مراجعه را
          مشخص کنید.
        </p>
      </header>
      {salons.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          در حال حاضر سالنی برای رزرو عمومی فعال نیست.
        </p>
      ) : (
        <div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {salons.map((salon) => (
            <Link
              key={salon.slug}
              to="/salon/$slug"
              params={{ slug: salon.slug }}
              className="group overflow-hidden rounded-3xl border bg-card transition hover:border-primary"
            >
              {salon.image ? (
                <img
                  src={salon.image}
                  alt={`فضای نمونه ${salon.name}`}
                  loading="lazy"
                  className="h-48 w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
              ) : (
                <div className="h-48 bg-secondary" />
              )}
              <div className="p-4">
                <h2 className="font-extrabold">{salon.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{salon.city}</p>
                {salon.tagline && (
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
                    {salon.tagline}
                  </p>
                )}
                <p className="mt-3 text-sm font-bold text-primary">مشاهده خدمات و رزرو نوبت</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

function BookingCard({ booking: b }: { booking: MyBooking }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const cancel = useServerFn(cancelBooking);
  const mutation = useMutation({
    mutationFn: () => cancel({ data: { bookingId: b.id } }),
    onSuccess: (r) => {
      if (r === "cancelled") toast.success(CANCEL_MESSAGE[r]);
      else toast.error(CANCEL_MESSAGE[r]);
      void queryClient.invalidateQueries({ queryKey: ["account", "bookings"] });
    },
    onError: () => toast.error(CANCEL_MESSAGE.failed),
  });
  return (
    <li className="rounded-2xl border bg-card p-5">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-right"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="min-w-0">
          <span className="block truncate font-bold">{b.salon.name}</span>
          <span className="text-sm text-muted-foreground">
            {jalaliLong(b.day)}
            {b.start !== null && `، ساعت ${clock(b.start)}`}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-bold">
          {BOOKING_STATUS_LABEL[b.status] ?? b.status}
        </span>
      </button>
      {open && (
        <div className="mt-4 grid gap-2 border-t pt-4 text-sm">
          <ul className="grid gap-1">
            {b.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3">
                <span>
                  {i.service} · {i.specialist} · {clock(i.start)}
                  {i.end !== null && ` تا ${clock(i.end)}`}
                </span>
                <span className="shrink-0">{toman(i.price)}</span>
              </li>
            ))}
          </ul>
          <p className="font-bold">جمع: {toman(b.total)}</p>
          <p className="text-muted-foreground">
            کد پیگیری <span dir="ltr">{b.code}</span>
          </p>
          <p className="text-muted-foreground">
            {[b.salon.address, b.salon.city].filter(Boolean).join("، ")}
            {b.salon.phone && (
              <>
                {" · "}
                <a href={`tel:${b.salon.phone}`} dir="ltr" className="text-primary">
                  {b.salon.phone}
                </a>
              </>
            )}
          </p>
          {b.canCancel ? (
            <button
              className={`${outlineButton} justify-self-start text-destructive`}
              disabled={mutation.isPending}
              onClick={() => {
                if (window.confirm("این نوبت لغو شود؟")) mutation.mutate();
              }}
            >
              لغو نوبت
            </button>
          ) : (
            !b.isPast &&
            b.status === "confirmed" && (
              <p className="text-xs text-muted-foreground">
                طبق قانون سالن، لغو تا {minutesText(b.cancelUntilMin)} پیش از نوبت ممکن است و این
                مهلت گذشته است. برای تغییر با سالن تماس بگیرید.
              </p>
            )
          )}
        </div>
      )}
    </li>
  );
}
