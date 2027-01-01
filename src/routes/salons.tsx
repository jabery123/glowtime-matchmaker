import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import SalonCard from "@/components/site/SalonCard";
import SiteFooter from "@/components/site/SiteFooter";
import SiteHeader from "@/components/site/SiteHeader";
import { getHomeSalons } from "@/lib/home-data";

const searchSchema = z.object({
  city: z.string().optional(),
  service: z.string().optional(),
});

export const Route = createFileRoute("/salons")({
  validateSearch: (search) => searchSchema.parse(search),
  loader: () => getHomeSalons(),
  head: () => ({
    meta: [
      { title: "فهرست سالن‌های زیبایی | SalonOS" },
      {
        name: "description",
        content: "سالن‌های زیبایی را بر اساس شهر و خدمات پیدا کنید و نوبت بگیرید.",
      },
    ],
  }),
  component: SalonDirectoryPage,
});

function SalonDirectoryPage() {
  const { salons, services } = Route.useLoaderData();
  const { city, service } = Route.useSearch();
  const navigate = useNavigate();
  const cities = [
    ...new Set(
      salons.map((salon) => salon.city).filter((value): value is string => Boolean(value)),
    ),
  ];
  const visible = salons.filter(
    (salon) => (!city || salon.city === city) && (!service || salon.services.includes(service)),
  );

  const updateFilters = (nextCity: string, nextService: string) => {
    void navigate({
      to: "/salons",
      search: { city: nextCity || undefined, service: nextService || undefined },
    });
  };

  return (
    <div className="min-h-screen bg-brand-cream">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-5 py-10 md:py-14">
        <header className="mb-7">
          <p className="text-xs font-medium text-brand-gold-deep">SalonOS</p>
          <h1 className="mt-2 text-2xl font-bold text-brand-ink sm:text-3xl">
            فهرست سالن‌های زیبایی
          </h1>
          <p className="mt-2 text-sm leading-7 text-brand-muted">
            سالن موردنظر را پیدا کنید و برای مشاهده خدمات و رزرو وارد صفحه آن شوید.
          </p>
        </header>

        <div className="mb-7 grid gap-3 rounded-2xl border border-brand-line bg-card p-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-medium text-brand-muted">
            شهر
            <select
              value={city ?? ""}
              onChange={(event) => updateFilters(event.target.value, service ?? "")}
              className="h-11 rounded-xl border border-brand-line bg-background px-3 text-sm text-brand-ink"
            >
              <option value="">همه شهرها</option>
              {cities.map((cityName) => (
                <option key={cityName} value={cityName}>
                  {cityName}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-brand-muted">
            نوع خدمت
            <select
              value={service ?? ""}
              onChange={(event) => updateFilters(city ?? "", event.target.value)}
              className="h-11 rounded-xl border border-brand-line bg-background px-3 text-sm text-brand-ink"
            >
              <option value="">همه خدمات</option>
              {services.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-brand-line bg-card p-8 text-center">
            <p className="text-sm text-brand-muted">
              {salons.length === 0
                ? "هنوز سالنی برای نمایش ثبت نشده است."
                : "با این فیلترها سالنی پیدا نشد."}
            </p>
            <Link
              to="/auth"
              search={{ next: "salon-register" }}
              className="mt-4 inline-flex text-sm font-medium text-brand-gold-deep"
            >
              ثبت سالن در SalonOS
            </Link>
          </div>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((salon) => (
              <li key={salon.slug}>
                <SalonCard
                  salon={salon}
                  serviceNames={services
                    .filter((item) => salon.services.includes(item.slug))
                    .map((item) => item.name)}
                />
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
