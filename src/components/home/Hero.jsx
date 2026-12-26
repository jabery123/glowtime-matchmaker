import { Sparkles } from "lucide-react";
import SearchBar from "./SearchBar";

const HERO_IMAGE =
  "https://media.base44.com/images/public/6b2ffa956daca5d3090a229a/db61eb3ce61934f5ba55b2efb4534e86_generated_5d4067a2.png";

export default function Hero({ cities = [], services = [], onSearch }) {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 right-[-14%] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(197,160,89,0.18),transparent_66%)]"
      />
      <div className="relative mx-auto max-w-6xl px-5 pb-14 pt-9 md:pb-24 md:pt-16">
        <div className="grid items-center gap-11 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14">
          <div className="rise">
            <p className="eyebrow">رزرو هوشمند، برای سالن‌های زیبایی ایران</p>

            <h1 className="mt-5 text-[31px] font-semibold leading-[1.4] text-brand-ink sm:text-[40px] sm:leading-[1.34] lg:text-[50px] lg:leading-[1.3]">
              سالن را انتخاب کن؛
              <br />
              <span className="text-brand-gold-deep">زمان</span> را به SalonOS بسپار.
            </h1>

            <p className="mt-5 max-w-[30rem] text-[14px] leading-8 text-brand-muted sm:text-[15px]">
              چند خدمت، چند متخصص و چند بازه‌ی زمانی را هم‌زمان می‌سنجیم و کوتاه‌ترین و
              مناسب‌ترین مراجعه را پیشنهاد می‌دهیم — با قیمت و مدت شفاف هر خدمت.
            </p>

            <SearchBar className="mt-7" cities={cities} services={services} onSearch={onSearch} />

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-brand-muted">
              <span>بدون تماس تلفنی</span>
              <span className="h-1 w-1 rounded-full bg-brand-gold/60" />
              <span>قیمت و مدت شفاف</span>
              <span className="h-1 w-1 rounded-full bg-brand-gold/60" />
              <span>نمونه پیشنهاد هوشمند زمان</span>
            </div>
          </div>

          <div className="relative rise" style={{ animationDelay: "120ms" }}>
            <div className="arch relative overflow-hidden bg-brand-sand shadow-[0_50px_90px_-55px_rgba(26,26,26,0.6)]">
              <img
                src={HERO_IMAGE}
                alt="فضای آرام یک سالن زیبایی مدرن با قوس و آینه"
                className="h-[380px] w-full object-cover sm:h-[460px] lg:h-[520px]"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-brand-ink/25 via-transparent to-transparent"
              />
            </div>

            <div className="absolute bottom-4 left-4 w-[236px] rounded-2xl border border-white/60 bg-white/95 p-4 shadow-[0_30px_60px_-32px_rgba(26,26,26,0.55)] backdrop-blur sm:bottom-6 sm:left-6">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-brand-gold-deep">
                <Sparkles className="h-3.5 w-3.5" />
                پیشنهاد هوشمند
              </div>
              <p className="mt-2 text-[13px] font-semibold text-brand-ink">کوتاهی مو + مانیکور</p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-brand-muted">
                <span>امروز، ۱۴:۳۰</span>
                <span>۲ ساعت و ۱۰ دقیقه</span>
              </div>
              <div className="mt-3 h-px bg-brand-line" />
              <div className="mt-3 flex items-center justify-between">
                <span className="text-[11px] text-brand-muted">۲ خدمت · ۱ مراجعه</span>
                <span className="rounded-full bg-brand-ink px-3 py-1 text-[10px] text-brand-cream">
                  رزرو
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
