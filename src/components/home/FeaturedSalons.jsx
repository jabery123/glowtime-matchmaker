import { Link } from "@tanstack/react-router";
import SalonCard from "@/components/site/SalonCard";
import { featuredSalons, serviceNamesOf } from "@/lib/salon-helpers";

export default function FeaturedSalons({ salons = [], services = [] }) {
  const list = featuredSalons(salons, salons.length);

  return (
    <section id="salons" className="py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-5">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="eyebrow">منتخب SalonOS</p>
            <h2 className="mt-3.5 max-w-md text-[26px] font-semibold leading-[1.4] text-brand-ink sm:text-[34px] sm:leading-[1.35]">
              سالن‌هایی که نوبتشان زنده است
            </h2>
          </div>
          <Link
            to="/"
            hash="salons"
            className="border-b border-brand-ink/25 pb-1 text-[12.5px] text-brand-ink transition-colors hover:border-brand-gold"
          >
            همه سالن‌ها
          </Link>
        </div>

        {list.length === 0 ? (
          <p className="mt-10 rounded-2xl border border-dashed border-brand-line bg-white/60 px-6 py-10 text-center text-[13px] text-brand-muted">
            سالنی با این فیلترها پیدا نشد. فیلترها را تغییر بده.
          </p>
        ) : (
          <div className="mt-9 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((salon) => (
              <SalonCard
                key={salon.slug}
                salon={salon}
                serviceNames={serviceNamesOf(salon, services)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
