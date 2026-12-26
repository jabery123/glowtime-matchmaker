// ⚠ نیازمند تطبیق — تنها فایلی که باید به دیتابیس واقعی وصل شود.
// قرارداد کامل داده: docs/data-contract.md
// هیچ داده‌ی ساختگی در این فایل نیست؛ فقط نقشه‌برداری ستون‌ها.
import { createServerFn } from "@tanstack/react-start";

// ⚠ این import را با تابع واقعی «فهرست سالن‌های منتشرشده» در پروژه عوض کن.
//    خروجی آن باید آرایه‌ای از ردیف‌های سالن باشد.
import { listPublishedSalons } from "@/lib/booking.functions";

const SERVICES = [
  { slug: "hair", name: "مو" },
  { slug: "nails", name: "ناخن" },
  { slug: "skin", name: "پوست" },
  { slug: "makeup", name: "میکاپ" },
  { slug: "brows", name: "ابرو و مژه" },
  { slug: "spa", name: "اسپا و بدن" },
];

export const getHomeSalons = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await listPublishedSalons();

  const salons = rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    city: row.city,
    area: row.area ?? "",
    tagline: row.tagline ?? "",
    image: row.image_url ?? "",
    services: row.services ?? [],
    price_from: row.price_from ?? 0,
    specialists_count: row.specialists_count ?? 0,
    featured: row.featured ?? false,
  }));

  return {
    salons,
    services: SERVICES,
    cities: [...new Set(salons.map((salon) => salon.city).filter(Boolean))],
  };
});
