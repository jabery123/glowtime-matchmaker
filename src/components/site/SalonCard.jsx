import { Link } from "@tanstack/react-router";
import { ArrowLeft, MapPin } from "lucide-react";
import { toman } from "@/lib/format";

export default function SalonCard({ salon, serviceNames = [], vip = false }) {
  return (
    <Link to="/salon/$slug" params={{ slug: salon.slug }} className="group block">
      <div className="arch-soft relative overflow-hidden bg-brand-sand">
        {salon.image ? (
          <img
            src={salon.image}
            alt={"فضای " + salon.name}
            loading="lazy"
            className="h-[250px] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] sm:h-[270px]"
          />
        ) : (
          <div className="h-[250px] w-full bg-[radial-gradient(circle_at_30%_20%,#e8dccd,transparent_70%)] sm:h-[270px]" />
        )}
        <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-brand-cream/90 px-2.5 py-1 text-[10.5px] text-brand-ink backdrop-blur">
          <MapPin className="h-3 w-3 text-brand-gold-deep" />
          {salon.city}
        </span>
        <span className="absolute left-4 top-4 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur">
          {vip ? "VIP ویژه" : "تصویر نمونه"}
        </span>
      </div>

      <div className="px-0.5 pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[16px] font-semibold text-brand-ink">{salon.name}</h3>
          <span className="shrink-0 text-[11px] text-brand-muted">{salon.area}</span>
        </div>

        <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-6 text-brand-muted">
          {salon.tagline}
        </p>

        {serviceNames.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {serviceNames.slice(0, 3).map((serviceName) => (
              <span
                key={serviceName}
                className="rounded-full border border-brand-line px-2.5 py-0.5 text-[10.5px] text-brand-muted"
              >
                {serviceName}
              </span>
            ))}
          </div>
        )}

        {salon.price_from > 0 && (
          <div className="mt-3.5 flex items-center justify-between border-t border-brand-line/70 pt-3">
            <span className="text-[11.5px] text-brand-muted">
              از <span className="font-medium text-brand-ink">{toman(salon.price_from)}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-brand-gold-deep">
              مشاهده و رزرو
              <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-x-1" />
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}
