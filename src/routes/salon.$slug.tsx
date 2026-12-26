import {
  createFileRoute,
  Link,
  notFound,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, MapPin } from "lucide-react";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { getCatalog } from "@/lib/booking.functions";
import { salonCoverImage, specialistPortfolio } from "@/lib/demo-media";

const catalogQuery = (slug: string) =>
  queryOptions({
    queryKey: ["catalog", slug],
    queryFn: async () => {
      const catalog = await getCatalog({ data: { slug } });
      if (!catalog) throw notFound();
      return catalog;
    },
  });

export const Route = createFileRoute("/salon/$slug")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(catalogQuery(params.slug)),
  head: ({ loaderData }) => {
    const title = loaderData
      ? `رزرو نوبت ${loaderData.salon.name} | SalonOS`
      : "رزرو نوبت | SalonOS";
    const description = loaderData
      ? `رزرو آنلاین و هوشمند نوبت در ${loaderData.salon.name}، ${loaderData.salon.city}.`
      : "رزرو آنلاین نوبت سالن زیبایی.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        ...(loaderData ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  component: SalonPage,
  notFoundComponent: () => (
    <Message
      title="این سالن پیدا نشد"
      text="نشانی را بررسی کنید یا از فهرست سالن‌ها انتخاب کنید."
    />
  ),
  errorComponent: SalonError,
});

function Message({ title, text, onRetry }: { title: string; text: string; onRetry?: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      <div className="mt-6 flex gap-2">
        {onRetry && (
          <button
            onClick={onRetry}
            className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground"
          >
            تلاش دوباره
          </button>
        )}
        <Link to="/" className="rounded-full border px-5 py-2 text-sm font-bold">
          فهرست سالن‌ها
        </Link>
      </div>
    </main>
  );
}

function SalonError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <Message
      title="صفحه سالن باز نشد"
      text="مشکلی پیش آمد. دوباره تلاش کنید."
      onRetry={() => {
        void router.invalidate();
        reset();
      }}
    />
  );
}

function SalonPage() {
  const { slug } = Route.useParams();
  const { data: catalog } = useSuspenseQuery(catalogQuery(slug));
  const showcase = catalog.specialists.map((specialist, index) => {
    const offer = catalog.offers.find((item) => item.specialistId === specialist.id);
    const zone = catalog.services.find((service) => service.id === offer?.serviceId)?.zone;
    return { ...specialist, images: specialistPortfolio(zone, index) };
  });
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 pt-6 pb-24">
      <nav className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-bold hover:border-primary"
        >
          <ArrowRight className="size-4 shrink-0" />
          بازگشت به فهرست سالن‌ها
        </Link>
        <span className="text-sm font-bold text-primary">SalonOS</span>
      </nav>
      <div className="relative mt-4 overflow-hidden rounded-3xl">
        <img
          src={salonCoverImage(slug)}
          alt={`فضای نمونه ${catalog.salon.name}`}
          className="h-52 w-full object-cover sm:h-64"
          loading="eager"
        />
        <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-xs font-bold text-white backdrop-blur">
          تصویر نمونه
        </span>
      </div>
      <header className="mt-4 rounded-3xl bg-primary p-6 text-primary-foreground">
        <h1 className="text-2xl font-extrabold">{catalog.salon.name}</h1>
        <p className="mt-2 text-sm opacity-90">{catalog.salon.tagline}</p>
        <p className="mt-3 flex items-center gap-1 text-sm opacity-90">
          <MapPin className="size-4 shrink-0" />
          {catalog.salon.city}، {catalog.salon.address}
        </p>
      </header>
      {showcase.length > 0 && (
        <section className="mt-7">
          <div className="mb-3">
            <h2 className="text-lg font-extrabold">متخصصان و نمونه‌کارها</h2>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              تصاویر نمایشی برای بررسی چیدمان گالری؛ نمونه‌کار واقعی متخصصان پس از ثبت در پنل
              جایگزین می‌شود.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {showcase.map((specialist) => (
              <article
                key={specialist.id}
                className="overflow-hidden rounded-2xl border bg-card p-3"
              >
                <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-xl">
                  {specialist.images.map((src, index) => (
                    <img
                      key={src + index}
                      src={src}
                      alt={`نمونه‌کار نمایشی ${specialist.title}`}
                      loading="lazy"
                      className="h-24 w-full object-cover"
                    />
                  ))}
                </div>
                <h3 className="mt-3 font-bold">{specialist.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{specialist.title}</p>
              </article>
            ))}
          </div>
        </section>
      )}
      <BookingFlow catalog={catalog} />
    </main>
  );
}
