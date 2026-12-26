import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export default function FinalCta() {
  return (
    <section className="relative overflow-hidden bg-brand-sand/40 py-16 md:py-24">
      <div className="mx-auto max-w-3xl px-5 text-center">
        <p className="eyebrow eyebrow-center justify-center">شروع</p>
        <h2 className="mt-4 text-[27px] font-semibold leading-[1.45] text-brand-ink sm:text-[38px] sm:leading-[1.38]">
          وقتِ زیبایی‌ات را
          <span className="text-brand-gold-deep"> هوشمند </span>
          بگیر.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-[13.5px] leading-8 text-brand-muted">
          سالن‌ها را ببین، خدمت‌هایت را انتخاب کن و بهترین زمان را رزرو کن. اگر سالن
          داری، همین امروز حضورت را در SalonOS ثبت کن.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/" hash="salons"
            className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-ink px-7 text-[13px] font-medium text-brand-cream transition-colors hover:bg-brand-plum sm:w-auto"
          >
            دیدن سالن‌ها
            <ArrowLeft className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-1" />
          </Link>
          <Link
            to="/auth" search={{ next: "salon-register" }}
            className="inline-flex h-12 w-full items-center justify-center rounded-full border border-brand-ink/20 px-7 text-[13px] font-medium text-brand-ink transition-colors hover:border-brand-ink/40 sm:w-auto"
          >
            ثبت سالن
          </Link>
        </div>
      </div>
    </section>
  );
}
