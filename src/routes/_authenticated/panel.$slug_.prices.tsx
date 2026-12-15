import { useState } from "react";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { getSalonOffers, updateOffer } from "@/lib/panel.functions";
import { OFFER_LIMITS, offerProblem, parseWholeNumber, type OfferField } from "@/lib/offer-rules";
import { faNumber } from "@/lib/format";

const offersQuery = (slug: string) =>
  queryOptions({
    queryKey: ["panel", "offers", slug],
    queryFn: () => getSalonOffers({ data: { slug } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/prices")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(offersQuery(params.slug)),
  head: () => ({
    meta: [
      { title: "قیمت و مدت خدمات | SalonOS" },
      { name: "description", content: "قیمت و مدت خدمات هر متخصص سالن در SalonOS." },
      { property: "og:title", content: "قیمت و مدت خدمات | SalonOS" },
      { property: "og:description", content: "قیمت و مدت خدمات هر متخصص سالن در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PricesPage,
  errorComponent: PricesError,
  notFoundComponent: () => <NoAccess />,
});

function BackLink() {
  return (
    <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
      <ChevronRight className="size-4" />
      پنل مدیریت
    </Link>
  );
}

function NoAccess() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-xl font-bold">به این سالن دسترسی ندارید</h1>
      <p className="text-sm leading-7 text-muted-foreground">
        این سالن وجود ندارد یا ایمیل شما مدیر آن نیست.
      </p>
      <BackLink />
    </main>
  );
}

function PricesError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">قیمت‌ها باز نشد</h1>
      <button
        onClick={() => {
          void router.invalidate();
          reset();
        }}
        className="mt-6 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground"
      >
        تلاش دوباره
      </button>
    </main>
  );
}

type Offer = { id: string; service: string; duration: number; cleanup: number; price: number };

const FIELDS: { key: OfferField; label: string; error: string }[] = [
  {
    key: "duration",
    label: "مدت (دقیقه)",
    error: `مدت باید بین ${faNumber(OFFER_LIMITS.duration.min)} تا ${faNumber(OFFER_LIMITS.duration.max)} دقیقه باشد.`,
  },
  {
    key: "cleanup",
    label: "آماده‌سازی بعد از کار (دقیقه)",
    error: `آماده‌سازی باید بین ${faNumber(OFFER_LIMITS.cleanup.min)} تا ${faNumber(OFFER_LIMITS.cleanup.max)} دقیقه باشد.`,
  },
  { key: "price", label: "قیمت (تومان)", error: "قیمت را به عدد و بدون اعشار بنویسید." },
];

function OfferForm({ slug, offer }: { slug: string; offer: Offer }) {
  const [text, setText] = useState<Record<OfferField, string>>({
    duration: String(offer.duration),
    cleanup: String(offer.cleanup),
    price: String(offer.price),
  });
  const [problem, setProblem] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const save = useServerFn(updateOffer);
  const mutation = useMutation({
    mutationFn: (values: { duration: number; cleanup: number; price: number }) =>
      save({ data: { slug, offerId: offer.id, ...values } }),
    onSuccess: (result) => {
      if (result.ok) toast.success("ذخیره شد");
      else
        toast.error(
          result.reason === "forbidden"
            ? "اجازه این تغییر را ندارید"
            : "ذخیره نشد. دوباره تلاش کنید.",
        );
    },
    onError: () => toast.error("ذخیره نشد. دوباره تلاش کنید."),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["panel", "offers", slug] }),
        queryClient.invalidateQueries({ queryKey: ["catalog", slug] }),
        queryClient.invalidateQueries({ queryKey: ["suggestions", slug] }),
      ]),
  });
  const changed = FIELDS.some((f) => parseWholeNumber(text[f.key]) !== offer[f.key]);

  return (
    <form
      data-testid="offer"
      className="py-4"
      onSubmit={(event) => {
        event.preventDefault();
        const values = {
          duration: parseWholeNumber(text.duration) ?? Number.NaN,
          cleanup: parseWholeNumber(text.cleanup) ?? Number.NaN,
          price: parseWholeNumber(text.price) ?? Number.NaN,
        };
        const bad = offerProblem(values);
        setProblem(bad ? (FIELDS.find((f) => f.key === bad)?.error ?? null) : null);
        if (!bad) mutation.mutate(values);
      }}
    >
      <p className="font-bold">{offer.service}</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
        {FIELDS.map((field) => {
          const id = `${offer.id}-${field.key}`;
          return (
            <div
              key={field.key}
              className={field.key === "price" ? "col-span-2 min-w-0 sm:col-span-1" : "min-w-0"}
            >
              <label htmlFor={id} className="block text-xs text-muted-foreground">
                {field.label}
              </label>
              <input
                id={id}
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                value={text[field.key]}
                onChange={(event) =>
                  setText((prev) => ({ ...prev, [field.key]: event.target.value }))
                }
                className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-base font-bold tabular-nums"
              />
            </div>
          );
        })}
        <button
          type="submit"
          disabled={!changed || mutation.isPending}
          className="col-span-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40 sm:col-span-1"
        >
          ذخیره
        </button>
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}

function PricesPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(offersQuery(slug));
  if (!data) return <NoAccess />;

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <BackLink />
      <h1 className="mt-4 text-2xl font-extrabold">قیمت و مدت خدمات</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      <p className="mt-4 text-sm leading-7 text-muted-foreground">
        هر متخصص برای هر خدمت مدت و قیمت خودش را دارد. تغییرها فقط روی نوبت‌های جدید اثر می‌گذارد و
        نوبت‌های ثبت‌شده همان قیمت و ساعت قبلی را نگه می‌دارند.
      </p>

      {data.specialists.map((specialist) => (
        <section key={specialist.id} className="mt-8" aria-labelledby={`sp-${specialist.id}`}>
          <h2 id={`sp-${specialist.id}`} className="text-lg font-bold">
            {specialist.name}
            {specialist.title && (
              <span className="ms-2 text-sm font-normal text-muted-foreground">
                {specialist.title}
              </span>
            )}
          </h2>
          {specialist.offers.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">
              برای این متخصص خدمتی ثبت نشده است.
            </p>
          ) : (
            <div className="mt-3 divide-y rounded-2xl border bg-card px-5">
              {specialist.offers.map((offer) => (
                // The key carries the saved values, so a row starts fresh from what the database now holds.
                <OfferForm
                  key={`${offer.id}-${offer.duration}-${offer.cleanup}-${offer.price}`}
                  slug={slug}
                  offer={offer}
                />
              ))}
            </div>
          )}
        </section>
      ))}
    </main>
  );
}
