import { getSalons } from "@/lib/booking.functions";
import { salonCoverImage } from "@/lib/demo-media";

const CATEGORIES = [
  { slug: "hair", name: "مو" },
  { slug: "nails", name: "ناخن" },
  { slug: "skin", name: "پوست و مراقبت" },
  { slug: "spa", name: "اسپا و بدن" },
];

export async function getHomeSalons() {
  const rows = await getSalons();
  const salons = rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    city: row.city,
    area: row.address ?? "",
    tagline: row.tagline ?? "",
    image: salonCoverImage(row.slug),
    services: row.services ?? [],
    price_from: 0,
    specialists_count: 0,
    featured: false,
  }));
  const available = new Set(salons.flatMap((salon) => salon.services));
  return {
    salons,
    services: CATEGORIES.filter((category) => available.has(category.slug)),
    cities: [...new Set(salons.map((salon) => salon.city).filter(Boolean))],
  };
}
