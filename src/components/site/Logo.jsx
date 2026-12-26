import { Link } from "@tanstack/react-router";

export default function Logo({ compact = false }) {
  return (
    <Link to="/" className="group inline-flex items-center gap-3">
      <span className="relative grid h-10 w-10 shrink-0 place-items-center">
        <span className="absolute inset-0 rounded-full border border-brand-gold/60 transition-colors duration-500 group-hover:border-brand-gold" />
        <span className="absolute inset-[6px] rounded-full border border-brand-gold/25" />
        <span className="h-1.5 w-1.5 rounded-full bg-brand-gold transition-transform duration-500 group-hover:scale-125" />
      </span>
      <span className="flex flex-col">
        <span className="text-[17px] font-semibold leading-none tracking-[0.18em] text-brand-ink">
          SalonOS
        </span>
        {!compact && (
          <span className="mt-1.5 text-[10px] font-light leading-none text-brand-muted">
            رزرو هوشمند سالن زیبایی
          </span>
        )}
      </span>
    </Link>
  );
}
