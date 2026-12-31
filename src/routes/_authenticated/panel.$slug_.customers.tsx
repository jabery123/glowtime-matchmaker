import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { CrmBackLink, CrmUnavailable } from "@/components/panel/CrmNotice";
import { getSalonCustomers } from "@/lib/crm.functions";
import { isFeatureEnabled } from "@/lib/features";
import { faDigits, faNumber, jalaliLongWithYear } from "@/lib/format";

const customersQuery = (slug: string, search: string) =>
  queryOptions({
    queryKey: ["crm", "customers", slug, search],
    queryFn: () => getSalonCustomers({ data: { slug, search } }),
    placeholderData: keepPreviousData,
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/customers")({
  head: () => ({
    meta: [{ title: "مشتریان سالن | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: CustomersPage,
});

function CustomersPage() {
  const { slug } = Route.useParams();
  const enabled = isFeatureEnabled("crm");
  const [search, setSearch] = useState("");
  const term = search.trim();
  const { data, isPending } = useQuery({ ...customersQuery(slug, term), enabled });

  if (!enabled) return <CrmUnavailable slug={slug} disabled />;
  if (isPending) return <main className="mx-auto max-w-2xl px-5 py-10">در حال بارگذاری…</main>;
  if (!data) return <CrmUnavailable slug={slug} disabled={false} />;

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <CrmBackLink slug={slug} />
      <h1 className="mt-4 text-2xl font-extrabold">مشتریان سالن</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      <Input
        className="mt-6"
        placeholder="جست‌وجوی نام یا شماره موبایل"
        value={search}
        maxLength={60}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="جست‌وجوی مشتری"
      />
      {data.customers.length === 0 ? (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          {term ? "مشتری‌ای با این مشخصات پیدا نشد." : "هنوز مشتری‌ای از رزروها ثبت نشده است."}
        </p>
      ) : (
        <ul className="mt-6 divide-y rounded-2xl border bg-card">
          {data.customers.map((c) => (
            <li key={c.id}>
              <Link
                to="/panel/$slug/customers/$customerId"
                params={{ slug, customerId: c.id }}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50"
              >
                <span className="min-w-0">
                  <span className="block truncate font-bold">{c.name || "بدون نام"}</span>
                  <span className="block text-sm text-muted-foreground" dir="ltr">
                    {faDigits(c.phone)}
                  </span>
                </span>
                <span className="shrink-0 text-left text-xs text-muted-foreground">
                  {faNumber(c.visits)} نوبت
                  {c.lastDay && (
                    <span className="block">آخرین: {jalaliLongWithYear(c.lastDay)}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
