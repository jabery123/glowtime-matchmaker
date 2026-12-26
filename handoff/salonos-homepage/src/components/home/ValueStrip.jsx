const ITEMS = [
  { title: "رزرو چندخدمتی", note: "چند خدمت، یک مراجعه" },
  { title: "انتخاب متخصص", note: "یا کاملاً بدون ترجیح" },
  { title: "پیشنهاد زمان", note: "زودترین و کوتاه‌ترین" },
  { title: "قیمت شفاف", note: "قبل از تأیید رزرو" },
];

export default function ValueStrip() {
  return (
    <section className="border-y border-brand-line/70 bg-brand-sand/45">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-brand-line/70 px-2 md:grid-cols-4">
        {ITEMS.map((item) => (
          <div key={item.title} className="px-4 py-6 md:px-6 md:py-7">
            <p className="text-[13px] font-medium text-brand-ink">{item.title}</p>
            <p className="mt-1 text-[11.5px] text-brand-muted">{item.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
