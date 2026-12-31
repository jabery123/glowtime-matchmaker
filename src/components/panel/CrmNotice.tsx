import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

/** Back to the salon's bookings, the page the customer list opens from. */
export function CrmBackLink({ slug, label = "نوبت‌های سالن" }: { slug: string; label?: string }) {
  return (
    <Link
      to="/panel/$slug/bookings"
      params={{ slug }}
      className="inline-flex items-center gap-1 text-sm font-bold text-primary"
    >
      <ChevronRight className="size-4" />
      {label}
    </Link>
  );
}

/** Shown when the CRM feature is off or the account is not this salon's front desk. */
export function CrmUnavailable({ slug, disabled }: { slug: string; disabled: boolean }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-xl font-bold">
        {disabled ? "بخش مشتریان هنوز فعال نشده است" : "به مشتریان این سالن دسترسی ندارید"}
      </h1>
      <p className="text-sm leading-7 text-muted-foreground">
        {disabled
          ? "این بخش پس از آماده‌شدن دیتابیس سالن فعال می‌شود."
          : "فقط مالک، مدیر و پذیرش فعال سالن مشتریان را می‌بینند."}
      </p>
      <CrmBackLink slug={slug} />
    </main>
  );
}
