import { useState } from "react";
import { MapPin, Sparkles, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export default function SearchBar({
  cities = [],
  services = [],
  initialCity = "",
  initialService = "",
  onSearch,
  className = "",
}) {
  const [city, setCity] = useState(initialCity);
  const [service, setService] = useState(initialService);

  const submit = (event) => {
    event.preventDefault();
    onSearch?.({ city, service });
  };

  return (
    <form
      onSubmit={submit}
      className={cn(
        "rounded-[22px] border border-brand-line bg-white p-2 shadow-[0_28px_70px_-48px_rgba(26,26,26,0.55)]",
        className,
      )}
    >
      <div className="grid gap-1 sm:grid-cols-[1fr_1fr_auto]">
        <label className="group flex cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-3 transition-colors hover:bg-brand-sand/60">
          <MapPin className="h-4 w-4 shrink-0 text-brand-gold-deep" />
          <span className="sr-only">شهر</span>
          <select
            value={city}
            onChange={(event) => setCity(event.target.value)}
            className="w-full cursor-pointer appearance-none bg-transparent text-[13px] text-brand-ink outline-none"
          >
            <option value="">همه شهرها</option>
            {cities.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-3 transition-colors hover:bg-brand-sand/60 sm:border-s sm:border-brand-line/70">
          <Sparkles className="h-4 w-4 shrink-0 text-brand-gold-deep" />
          <span className="sr-only">خدمت</span>
          <select
            value={service}
            onChange={(event) => setService(event.target.value)}
            className="w-full cursor-pointer appearance-none bg-transparent text-[13px] text-brand-ink outline-none"
          >
            <option value="">همه خدمات</option>
            {services.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-ink px-6 text-[13px] font-medium text-brand-cream transition-colors hover:bg-brand-plum"
        >
          <Search className="h-4 w-4" />
          جست‌وجو
        </button>
      </div>
    </form>
  );
}
