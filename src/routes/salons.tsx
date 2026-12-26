import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Search } from "lucide-react";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import SalonCard from "@/components/site/SalonCard";
import SearchBar from "@/components/home/SearchBar";
import { getHomeSalons } from "@/lib/home-data";
import { serviceNamesOf } from "@/lib/salon-helpers";

export const Route = createFileRoute("/salons")({
  loader: () => getHomeSalons(),
  head: () => ({
    meta: [
      { title: "انتخاب سالن و رزرو نوبت | SalonOS" },
      { name: "description", content: "سالن زیبایی را بر اساس شهر و خدمات انتخاب کنید و نوبت بگیرید." },
      { property: "og:title", content: "انتخاب سالن و رزرو نوبت | SalonOS" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SalonDirectoryPage,
});

function SalonDirectoryPage() {
  const { salons, services, cities } = Route.useLoaderData();
  const [city, setCity] = useState("");
  const [service, setService] = useState("");
  const visible = salons.filter(
    (salon) =>
      (!city || salon.city === city) &&
      (!service || (salon.services ?? []).includes(service)),
  );

  return (
    <div className="min-h-screen bg-brand-cream">
      <SiteHeader />
      <main className="mx-auto min-h-[70vh] max-w-6xl px-5 py-10 md:py-16">
        <Link to="/panel" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-brand-muted hover:text-brand-ink">
          <ArrowRight className="size-4" />
          بازگشت به حساب کاربری
        </Link>
        <header className="max-w-2xl">
          <p className="eyebrow">شروع یک رزرو تازه</p>
          <h1 className="mt-3 text-3xl font-semibold text-brand-ink sm:text-4xl">
            سالن مناسب را انتخاب کنید
          </h1>
          <p className="mt-4 text-sm leading-8 text-brand-muted">
            شهر و زمینه خدمات را مشخص کنید؛ سپس وارد صفحه همان سالن شوید و خدمت، متخصص و زمان مراجعه را انتخاب کنید.
          </p>
        </header>
        <SearchBar
          className="mt-7 max-w-3xl"
          cities={cities}
          services={services}
          onSearch={({ city: nextCity, service: nextService }) => {
            setCity(nextCity);
            setService(nextService);
          }}
        />
        <section className="mt-12" aria-live="polite">
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold text-brand-ink">سالن‌های قابل رزرو</h2>
            <span className="text-xs text-brand-muted">{visible.length.toLocaleString("fa-IR")} سالن</span>
          </div>
          {visible.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-brand-line bg-white/60 px-6 py-12 text-center">
              <Search className="mx-auto size-7 text-brand-muted" />
              <p className="mt-3 font-semibold text-brand-ink">سالن متناسب با این فیلتر پیدا نشد</p>
              <button
                type="button"
                className="mt-3 text-sm font-bold text-brand-gold-deep underline"
                onClick={() => { setCity(""); setService(""); }}
              >
                پاک کردن فیلترها
              </button>
            </div>
          ) : (
            <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((salon) => (
                <SalonCard
                  key={salon.slug}
                  salon={salon}
                  serviceNames={serviceNamesOf(salon, services)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
