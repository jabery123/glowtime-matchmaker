import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check } from "lucide-react";

const MANAGER_IMAGE =
  "https://media.base44.com/images/public/6b2ffa956daca5d3090a229a/d291b5ca46b22476857b805247a5f96c_generated_6c1d9803.png";

const POINTS = [
  "متخصصان، ساعت کاری هفتگی و مرخصی‌ها، همه در یک پنل",
  "قیمت و مدت هر خدمت، برای هر متخصص جداگانه",
  "نوبت‌های روز و تغییر وضعیت هر مراجعه",
  "نقش‌ها و دسترسی‌ها: مدیر، همکار و متخصص",
];

export default function ForSalons() {
  return (
    <section id="for-salons" className="bg-brand-plum py-16 text-brand-cream md:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1fr_0.9fr] lg:gap-16">
        <div>
          <p className="inline-flex items-center gap-2.5 text-[12px] font-medium text-brand-gold">
            <span className="h-px w-6 bg-brand-gold/60" />
            برای مدیران سالن
          </p>

          <h2 className="mt-4 text-[26px] font-semibold leading-[1.42] sm:text-[34px] sm:leading-[1.36]">
            دفترِ کاغذی نوبت‌ها را
            <br />
            به یک پنل زنده تبدیل کن.
          </h2>

          <p className="mt-5 max-w-md text-[13.5px] leading-8 text-brand-cream/65">
            SalonOS فقط مشتری نمی‌آورد؛ ابزار کار روزانه‌ی سالن است. از ساعت کاری
            متخصص‌ها تا قیمت هر خدمت و وضعیت هر مراجعه، همه در یک جا و بدون
            هماهنگی تلفنی.
          </p>

          <ul className="mt-7 space-y-3.5">
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[13px] text-brand-cream/85">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-brand-gold/45">
                  <Check className="h-3 w-3 text-brand-gold" strokeWidth={2.4} />
                </span>
                {point}
              </li>
            ))}
          </ul>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link
              to="/auth" search={{ next: "salon-register" }}
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-brand-cream px-6 text-[13px] font-medium text-brand-ink transition-colors hover:bg-white"
            >
              ثبت سالن در SalonOS
              <ArrowLeft className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-1" />
            </Link>
            <Link
              to="/auth"
              className="text-[12.5px] text-brand-cream/70 underline-offset-4 transition-colors hover:text-brand-cream hover:underline"
            >
              ورود مدیران سالن
            </Link>
          </div>
        </div>

        <div className="relative">
          <div className="arch overflow-hidden border border-brand-cream/10">
            <img
              src={MANAGER_IMAGE}
              alt="میز پذیرش یک سالن زیبایی با نور طبیعی"
              loading="lazy"
              className="h-[300px] w-full object-cover sm:h-[380px]"
            />
          </div>
          <div className="absolute -bottom-4 right-4 rounded-2xl border border-brand-cream/15 bg-brand-plum/90 px-4 py-3 backdrop-blur sm:right-6">
            <p className="text-[11px] text-brand-cream/60">مدیریت یک‌جا</p>
            <p className="mt-1 text-[12.5px] font-medium text-brand-cream">
              متخصص · ساعت کاری · قیمت · نوبت
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
