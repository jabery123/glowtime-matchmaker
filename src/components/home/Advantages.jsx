import { Clock3, Layers, ReceiptText, UserRound, Zap } from "lucide-react";

const ITEMS = [
  {
    icon: Layers,
    title: "رزرو چندخدمتی",
    text: "چند خدمت را یک‌جا انتخاب کن؛ ترتیب درست خدمات و فاصله‌ی لازم بین‌شان را SalonOS می‌چیند.",
  },
  {
    icon: UserRound,
    title: "انتخاب متخصص یا بدون ترجیح",
    text: "اگر متخصص خاصی مد نظرت نیست، حالت بدون ترجیح سریع‌ترین زمان آزاد را پیدا می‌کند.",
  },
  {
    icon: Clock3,
    title: "پیشنهاد هوشمند زمان",
    text: "زودترین، کوتاه‌ترین و مناسب‌ترین گزینه‌ها در روزهای آینده، بر اساس ساعت کاری واقعی هر متخصص.",
  },
  {
    icon: Zap,
    title: "خدمات هم‌زمان",
    text: "اگر سالن اجازه بدهد، دو خدمت با دو متخصص هم‌زمان انجام می‌شود تا زمانت هدر نرود.",
  },
  {
    icon: ReceiptText,
    title: "قیمت و مدت شفاف",
    text: "قیمت و مدت هر خدمت، به‌همراه زمان آماده‌سازی، پیش از رزرو مشخص است؛ بدون غافلگیری.",
  },
];

export default function Advantages() {
  return (
    <section id="why" className="border-t border-brand-line/70 bg-white/60 py-16 md:py-24">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow">چرا SalonOS</p>
          <h2 className="mt-3.5 text-[26px] font-semibold leading-[1.42] text-brand-ink sm:text-[34px] sm:leading-[1.36]">
            رزروی که با منطق سالن کار می‌کند،
            <span className="text-brand-gold-deep"> نه با شانس.</span>
          </h2>
          <p className="mt-5 max-w-sm text-[13.5px] leading-8 text-brand-muted">
            یک نوبت فقط «یک ساعت» نیست؛ مدت خدمت، زمان آماده‌سازی، ساعت کاری متخصص و
            فاصله‌های لازم همه با هم تعیین می‌کنند چه زمانی واقعاً آزاد است. SalonOS
            همین محاسبه را به‌جای تو انجام می‌دهد.
          </p>
        </div>

        <ul className="divide-y divide-brand-line/80 border-t border-brand-line/80">
          {ITEMS.map((item, index) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="group flex gap-5 py-6">
                <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-brand-line bg-brand-cream text-brand-gold-deep transition-colors duration-300 group-hover:border-brand-gold/60">
                  <Icon className="h-[17px] w-[17px]" strokeWidth={1.6} />
                </span>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-[15px] font-semibold text-brand-ink">{item.title}</h3>
                    <span className="text-[10.5px] font-light text-brand-gold/70">
                      {"۰" + (index + 1)}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-md text-[12.5px] leading-7 text-brand-muted">
                    {item.text}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
