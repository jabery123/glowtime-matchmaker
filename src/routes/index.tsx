import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarClock, MapPin, Sparkles, Users } from "lucide-react";
import { getSalons } from "@/lib/booking.functions";

const salonsQuery = queryOptions({ queryKey: ["salons"], queryFn: () => getSalons() });

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(salonsQuery),
  head: () => ({
    meta: [
      { title: "SalonOS | نوبت‌دهی هوشمند سالن زیبایی" },
      {
        name: "description",
        content: "سالن خود را انتخاب کنید و بهترین زمان را برای چند خدمت در یک مراجعه بگیرید.",
      },
      { property: "og:title", content: "SalonOS | نوبت‌دهی هوشمند سالن زیبایی" },
      {
        property: "og:description",
        content: "سالن خود را انتخاب کنید و بهترین زمان را برای چند خدمت در یک مراجعه بگیرید.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const points = [
  {
    icon: Sparkles,
    title: "رزرو هوشمند",
    text: "چند خدمت را انتخاب کنید؛ کوتاه‌ترین و زودترین مراجعه پیشنهاد می‌شود.",
  },
  {
    icon: Users,
    title: "خدمات هم‌زمان",
    text: "خدماتی که با هم قابل انجام‌اند، هم‌زمان نزد دو متخصص چیده می‌شوند.",
  },
  {
    icon: CalendarClock,
    title: "قیمت و زمان هر متخصص",
    text: "هر متخصص مدت و قیمت خودش را دارد و شما پیش از رزرو می‌بینید.",
  },
];

function Index() {
  const { data: salons } = useSuspenseQuery(salonsQuery);
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 py-10 sm:py-16">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold tracking-wide text-primary">SalonOS</p>
        <Link to="/panel" className="rounded-full border px-4 py-1.5 text-sm font-bold">
          پنل مدیران سالن
        </Link>
      </div>
      <h1 className="mt-3 text-3xl leading-snug font-extrabold text-balance sm:text-5xl sm:leading-tight">
        همه خدمات زیبایی شما، در یک مراجعه و بهترین زمان
      </h1>
      <p className="mt-4 max-w-xl leading-8 text-muted-foreground">
        سالن را انتخاب کنید، خدمات را بگویید و چند پیشنهاد آماده بگیرید.
      </p>

      <h2 className="mt-12 text-lg font-bold">سالن‌ها</h2>
      <ul className="mt-4 grid gap-3">
        {salons.map((salon) => (
          <li key={salon.slug}>
            <Link
              to="/salon/$slug"
              params={{ slug: salon.slug }}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-primary"
            >
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">{salon.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">{salon.tagline}</p>
                <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="size-4 shrink-0" />
                  <span className="truncate">
                    {salon.city}، {salon.address}
                  </span>
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
                رزرو نوبت
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <ul className="mt-12 grid gap-4 sm:grid-cols-3">
        {points.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-2xl bg-secondary p-5">
            <Icon className="size-6 text-primary" />
            <p className="mt-3 font-bold">{title}</p>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
