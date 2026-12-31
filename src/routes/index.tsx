import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import Hero from "@/components/home/Hero";
import HomeSectionBlock from "@/components/home/HomeSections";
import { getHomeSalons } from "@/lib/home-data";
import { getDraftHome, getPublishedHome } from "@/lib/site-content.functions";

const searchSchema = z.object({
  preview: z.enum(["draft"]).optional(),
});

export const Route = createFileRoute("/")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({ preview: search.preview }),
  loader: async ({ deps }) => {
    // A signed-in platform admin may look at the draft before publishing; everyone else gets the
    // published snapshot, and a non-admin asking for the draft silently falls back to it.
    const draft = deps.preview === "draft" ? await getDraftHome() : null;
    const home = draft
      ? {
          sections: draft.sections.filter((section) => section.enabled),
          featured: draft.featured,
          versionId: draft.draftId,
        }
      : await getPublishedHome();
    return { ...(await getHomeSalons()), home, preview: draft !== null };
  },
  head: () => ({
    meta: [
      { title: "SalonOS | رزرو هوشمند سالن‌های زیبایی" },
      {
        name: "description",
        content:
          "سالن را انتخاب کنید، خدمات را مشخص کنید و بهترین زمان آزاد را برای یک مراجعه هوشمند ببینید.",
      },
      { property: "og:title", content: "SalonOS | رزرو هوشمند سالن‌های زیبایی" },
      {
        property: "og:description",
        content: "چند خدمت، چند متخصص و یک مراجعه؛ با پیشنهاد هوشمند زمان.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const { services, cities, home, preview } = Route.useLoaderData();
  const [city, setCity] = useState("");
  const [service, setService] = useState("");

  const onSearch = (next: { city: string; service: string }) => {
    setCity(next.city);
    setService(next.service);
    document.getElementById("featured-salons")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-brand-cream">
      <SiteHeader />
      {preview && (
        <p className="bg-brand-ink py-2 text-center text-[12px] text-brand-cream">
          پیش‌نمایش پیش‌نویس؛ این صفحه برای بازدیدکننده‌ها دیده نمی‌شود.
        </p>
      )}
      <main>
        <Hero cities={cities} services={services} onSearch={onSearch} />
        {home.sections.length === 0 ? (
          <section className="mx-auto max-w-6xl px-5 py-16 text-center">
            <p className="text-sm text-brand-muted">محتوای صفحه اصلی هنوز منتشر نشده است.</p>
            <Link to="/salons" className="mt-4 inline-block text-sm font-medium text-brand-gold-deep">
              دیدن همه سالن‌ها
            </Link>
          </section>
        ) : (
          home.sections.map((section) => (
            <HomeSectionBlock key={section.id} section={section} featured={home.featured} />
          ))
        )}
        {(city || service) && (
          <p className="mx-auto max-w-6xl px-5 pb-10 text-center text-xs text-brand-muted">
            فیلترها را در صفحه سالن‌ها ببینید:{" "}
            <Link to="/salons" className="font-medium text-brand-gold-deep">
              فهرست کامل سالن‌ها
            </Link>
          </p>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
