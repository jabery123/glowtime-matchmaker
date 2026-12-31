/** The section types the homepage knows how to render, and what the admin may pick. */
export const SECTION_KINDS = [
  "value_strip",
  "service_lines",
  "smart_booking",
  "features",
  "featured_salons",
  "activation",
  "pwa",
  "final_cta",
  "rich_text",
] as const;

export type SectionKind = (typeof SECTION_KINDS)[number];

export const KIND_LABEL: Record<SectionKind, string> = {
  value_strip: "نوار ارزش‌ها",
  service_lines: "لاین‌های خدمات",
  smart_booking: "رزرو هوشمند",
  features: "قابلیت‌های SalonOS",
  featured_salons: "سالن‌های منتخب و VIP",
  activation: "ثبت و فعال‌سازی سالن",
  pwa: "نصب روی اندروید و ویندوز",
  final_cta: "فراخوان پایانی",
  rich_text: "متن آزاد",
};

export const SECTION_HINT: Record<SectionKind, string> = {
  value_strip: "چهار عبارت کوتاه با یک توضیح زیر هر کدام.",
  service_lines: "لاین‌های خدمات؛ هر مورد یک عنوان و یک توضیح.",
  smart_booking: "سه پیشنهاد موتور رزرو: ارزان‌ترین، نزدیک‌ترین، کوتاه‌ترین.",
  features: "قابلیت‌های کلیدی سامانه برای مدیران سالن.",
  featured_salons: "سالن‌هایی که خودتان انتخاب می‌کنید؛ تعداد نمایش را هم همین‌جا تعیین می‌کنید.",
  activation: "مراحل ثبت‌نام و فعال‌سازی سالن.",
  pwa: "راهنمای نصب روی اندروید و ویندوز.",
  final_cta: "دکمه پایانی صفحه با دو لینک.",
  rich_text: "یک بلوک متن ساده با عنوان و توضیح.",
};

export const MAX_SECTIONS = 24;
export const MAX_ITEMS = 8;
export const FEATURED_LIMIT_MAX = 12;

export type SectionItem = { title: string; note?: string };
export type SectionData = {
  items?: SectionItem[];
  steps?: SectionItem[];
  limit?: number;
  allHref?: string;
  allLabel?: string;
  primaryLabel?: string;
  primaryHref?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
};

/** Reads the item list of a section, tolerating older or partial rows. */
export function itemsOf(
  data: SectionData | null | undefined,
  key: "items" | "steps" = "items",
): SectionItem[] {
  const raw = data?.[key];
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is SectionItem =>
        !!item && typeof item === "object" && typeof item.title === "string",
    )
    .map((item) => ({
      title: item.title,
      ...(typeof item.note === "string" ? { note: item.note } : {}),
    }))
    .slice(0, MAX_ITEMS);
}
