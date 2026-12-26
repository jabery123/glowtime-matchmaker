import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import Hero from "@/components/home/Hero";
import ValueStrip from "@/components/home/ValueStrip";
import FeaturedSalons from "@/components/home/FeaturedSalons";
import Advantages from "@/components/home/Advantages";
import ForSalons from "@/components/home/ForSalons";
import FinalCta from "@/components/home/FinalCta";
import { getHomeSalons } from "@/lib/home-data";

export const Route = createFileRoute("/")({
  loader: () => getHomeSalons(),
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
  const { salons, services, cities } = Route.useLoaderData();
  const [city, setCity] = useState("");
  const [service, setService] = useState("");

  const filtered = salons.filter(
    (salon) =>
      (!city || salon.city === city) && (!service || (salon.services ?? []).includes(service)),
  );

  const onSearch = (next: { city: string; service: string }) => {
    setCity(next.city);
    setService(next.service);
    document.getElementById("salons")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-brand-cream">
      <SiteHeader />
      <main>
        <Hero cities={cities} services={services} onSearch={onSearch} />
        <ValueStrip />
        <FeaturedSalons salons={filtered} services={services} />
        <Advantages />
        <ForSalons />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}
