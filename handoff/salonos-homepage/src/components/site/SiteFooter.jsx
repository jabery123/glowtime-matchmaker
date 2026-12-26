import { Link } from "@tanstack/react-router";
import Logo from "./Logo";

const COLUMNS = [
  {
    title: "سالن‌ها",
    links: [
      { label: "کشف سالن‌ها", to: "/", hash: "salons" },
      { label: "ثبت سالن", to: "/auth" },
    ],
  },
  {
    title: "SalonOS",
    links: [
      { label: "چرا SalonOS", to: "/", hash: "why" },
      { label: "برای مدیران سالن", to: "/", hash: "for-salons" },
      { label: "ورود مدیران", to: "/auth" },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="border-t border-brand-line/70 bg-brand-cream">
      <div className="mx-auto max-w-6xl px-5 py-12 md:py-16">
        <div className="grid gap-10 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-[16rem] text-[12px] leading-7 text-brand-muted">
              پلتفرم رزرو هوشمند سالن‌های زیبایی؛ چند خدمت، چند متخصص و چند سالن،
              با یک رزروِ درست.
            </p>
          </div>

          {COLUMNS.map((column) => (
            <div key={column.title}>
              <p className="text-[11.5px] font-medium text-brand-ink">{column.title}</p>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      to={link.to}
                      hash={link.hash}
                      className="text-[12px] text-brand-muted transition-colors hover:text-brand-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div>
            <p className="text-[11.5px] font-medium text-brand-ink">ارتباط</p>
            <ul className="mt-4 space-y-2.5 text-[12px] text-brand-muted">
              <li>پشتیبانی سالن‌ها و مشتریان</li>
              <li>پاسخ‌گویی در ساعات کاری</li>
              <li className="pt-2 text-[11px] text-brand-muted/80">
                برای سالن‌های زیبایی در سراسر ایران
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-brand-line/70 pt-6 sm:flex-row sm:items-center">
          <p className="text-[11px] text-brand-muted">© ۱۴۰۴ SalonOS — همه‌ی حقوق محفوظ است.</p>
          <p className="text-[11px] text-brand-muted">ساخته‌شده برای سالن‌های زیبایی ایران</p>
        </div>
      </div>
    </footer>
  );
}
