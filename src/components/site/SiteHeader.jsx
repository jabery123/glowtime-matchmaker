import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import Logo from "./Logo";
import { Button } from "@/components/ui/button";

const LINKS = [
  { to: "/", hash: "salons", label: "کشف سالن‌ها" },
  { to: "/", hash: "why", label: "چرا SalonOS" },
  { to: "/", hash: "for-salons", label: "برای مدیران سالن" },
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-brand-line/70 bg-brand-cream/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[74px] max-w-6xl items-center gap-6 px-5">
        <Logo />

        <nav className="hidden flex-1 items-center justify-center gap-8 md:flex">
          {LINKS.map((link) => (
            <Link
              key={link.label}
              to={link.to}
              hash={link.hash}
              className="text-[13px] text-brand-muted transition-colors hover:text-brand-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Button
            asChild
            variant="ghost"
            className="h-10 rounded-full px-4 text-[13px] font-normal text-brand-ink hover:bg-brand-sand"
          >
            <Link to="/auth">ورود مشتری</Link>
          </Button>
          <Button
            asChild
            className="h-10 rounded-full bg-brand-ink px-5 text-[13px] font-medium text-brand-cream hover:bg-brand-plum"
          >
            <Link to="/auth" search={{ next: "salon-register" }}>ثبت سالن</Link>
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "بستن منو" : "باز کردن منو"}
          aria-expanded={open}
          className="ms-auto grid h-10 w-10 place-items-center rounded-full border border-brand-line text-brand-ink md:hidden"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-brand-line/70 bg-brand-cream px-5 pb-5 pt-3 md:hidden">
          <nav className="flex flex-col">
            {LINKS.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                hash={link.hash}
                onClick={() => setOpen(false)}
                className="border-b border-brand-line/60 py-3 text-[14px] text-brand-ink"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button
              asChild
              variant="outline"
              className="h-11 rounded-full border-brand-ink/20 text-[13px] font-normal"
            >
              <Link to="/auth" onClick={() => setOpen(false)}>
                ورود مشتری
              </Link>
            </Button>
            <Button
              asChild
              className="h-11 rounded-full bg-brand-ink text-[13px] font-medium text-brand-cream"
            >
              <Link to="/auth" search={{ next: "salon-register" }} onClick={() => setOpen(false)}>
                ثبت سالن
              </Link>
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
