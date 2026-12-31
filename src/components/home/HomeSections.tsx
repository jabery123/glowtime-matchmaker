import { Link } from "@tanstack/react-router";
import SalonCard from "@/components/site/SalonCard";
import { cn } from "@/lib/utils";
import { itemsOf } from "@/lib/site-sections";
import type { FeaturedSalon, HomeSection } from "@/lib/site-content.server";

type Props = {
  section: HomeSection;
  featured: FeaturedSalon[];
};

const shell = "mx-auto max-w-6xl px-5";

/** One homepage block. Every block is data, so the admin adds or removes them without code. */
export default function HomeSectionBlock({ section, featured }: Props) {
  if (section.kind === "featured_salons") {
    return <FeaturedBlock section={section} featured={featured} />;
  }
  if (section.kind === "final_cta") return <FinalBlock section={section} />;
  return <StandardBlock section={section} />;
}

function Heading({ section, centered = false }: { section: HomeSection; centered?: boolean }) {
  return (
    <div className={cn(centered && "text-center")}>
      {section.title && (
        <h2 className="text-[26px] font-semibold leading-[1.4] text-brand-ink sm:text-[32px]">
          {section.title}
        </h2>
      )}
      {section.subtitle && (
        <p className="mt-3 max-w-2xl text-[13.5px] leading-8 text-brand-muted">
          {section.subtitle}
        </p>
      )}
    </div>
  );
}

function StandardBlock({ section }: { section: HomeSection }) {
  const items = itemsOf(section.data, section.kind === "activation" ? "steps" : "items");
  return (
    <section id={section.kind} className="py-14 md:py-20">
      <div className={shell}>
        <Heading section={section} />
        {section.image_url && (
          <div className="arch-soft mt-8 overflow-hidden border border-border">
            <img
              src={section.image_url}
              alt={section.title ?? ""}
              loading="lazy"
              className="h-[240px] w-full object-cover sm:h-[320px]"
            />
          </div>
        )}
        {section.body && !section.subtitle && (
          <p className="mt-3 max-w-2xl text-[13.5px] leading-8 text-brand-muted">{section.body}</p>
        )}
        {items.length > 0 && (
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((entry, index) => (
              <li key={entry.title} className="rounded-2xl border border-border bg-card p-4">
                <p className="text-[11px] font-medium text-brand-gold-deep">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <p className="mt-1.5 text-[13.5px] font-medium text-brand-ink">{entry.title}</p>
                {entry.note && (
                  <p className="mt-1 text-[12px] leading-6 text-brand-muted">{entry.note}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {section.cta_href && section.cta_label && (
          <Link
            to={section.cta_href}
            className="mt-8 inline-flex h-11 items-center rounded-full bg-brand-ink px-6 text-[13px] font-medium text-brand-cream"
          >
            {section.cta_label}
          </Link>
        )}
      </div>
    </section>
  );
}

function FeaturedBlock({ section, featured }: Props) {
  const limit = Math.min(section.data.limit ?? 3, featured.length);
  const shown = featured.slice(0, limit);
  return (
    <section
      id="featured-salons"
      className="border-y border-border/70 bg-brand-sand/40 py-14 md:py-20"
    >
      <div className={shell}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Heading section={section} />
          <Link
            to={section.data.allHref ?? "/salons"}
            className="text-[12.5px] font-medium text-brand-gold-deep underline-offset-4 hover:underline"
          >
            {section.data.allLabel ?? "دیدن همه سالن‌ها"}
          </Link>
        </div>
        {shown.length === 0 ? (
          <p className="mt-8 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-[13px] text-brand-muted">
            هنوز سالنی برای نمایش انتخاب نشده است.
          </p>
        ) : (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((salon) => (
              <li key={salon.salon_id}>
                <SalonCard
                  salon={{
                    slug: salon.slug,
                    name: salon.name,
                    city: salon.city ?? "",
                    area: "",
                    tagline: salon.tagline ?? "",
                    services: [],
                  }}
                  vip={salon.tier === "vip"}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function FinalBlock({ section }: { section: HomeSection }) {
  return (
    <section id="final-cta" className="bg-brand-plum py-16 text-brand-cream md:py-20">
      <div className={cn(shell, "text-center")}>
        {section.title && (
          <h2 className="text-[26px] font-semibold leading-[1.4] sm:text-[32px]">
            {section.title}
          </h2>
        )}
        {(section.subtitle ?? section.body) && (
          <p className="mx-auto mt-3 max-w-xl text-[13.5px] leading-8 text-brand-cream/65">
            {section.subtitle ?? section.body}
          </p>
        )}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          {section.data.primaryHref && section.data.primaryLabel && (
            <Link
              to={section.data.primaryHref}
              className="inline-flex h-12 items-center rounded-full bg-brand-cream px-6 text-[13px] font-medium text-brand-ink"
            >
              {section.data.primaryLabel}
            </Link>
          )}
          {section.data.secondaryHref && section.data.secondaryLabel && (
            <Link
              to={section.data.secondaryHref}
              className="inline-flex h-12 items-center rounded-full border border-brand-cream/30 px-6 text-[13px] font-medium text-brand-cream"
            >
              {section.data.secondaryLabel}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
