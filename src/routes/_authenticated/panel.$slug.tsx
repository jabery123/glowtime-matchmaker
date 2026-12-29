import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { getSalonSettings, updateSalonSetting } from "@/lib/panel.functions";
import { getSalonSetup } from "@/lib/setup.functions";
import SetupDashboard from "@/components/panel/SetupDashboard";
import type { SettingsChange } from "@/lib/panel.server";

const setupQuery = (slug: string) =>
  queryOptions({
    queryKey: ["panel", "setup", slug],
    queryFn: () => getSalonSetup({ data: { slug } }),
  });

const settingsQuery = (slug: string) =>
  queryOptions({
    queryKey: ["panel", "settings", slug],
    queryFn: () => getSalonSettings({ data: { slug } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(settingsQuery(params.slug)),
      context.queryClient.ensureQueryData(setupQuery(params.slug)),
    ]),
  head: () => ({
    meta: [
      { title: "تنظیمات سالن | SalonOS" },
      { name: "description", content: "تنظیمات رزرو سالن در SalonOS." },
      { property: "og:title", content: "تنظیمات سالن | SalonOS" },
      { property: "og:description", content: "تنظیمات رزرو سالن در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
  errorComponent: SettingsError,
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
        این سالن وجود ندارد یا حساب شما دسترسی مدیریتی ندارد.
      </p>
      <BackLink />
    </main>
  );
}

function SettingsError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">تنظیمات باز نشد</h1>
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

function ToggleRow(props: {
  id: string;
  title: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-4">
      <label htmlFor={props.id} className="min-w-0">
        <span className="block font-bold">{props.title}</span>
        {props.hint && (
          <span className="mt-1 block text-sm leading-7 text-muted-foreground">{props.hint}</span>
        )}
      </label>
      {/* The switch keeps its own left-to-right travel inside the right-to-left page. */}
      <Switch
        id={props.id}
        dir="ltr"
        className="shrink-0"
        checked={props.checked}
        disabled={props.disabled ?? false}
        onCheckedChange={props.onChange}
      />
    </div>
  );
}

function SettingsPage() {
  const { slug } = Route.useParams();
  const { data: settings } = useSuspenseQuery(settingsQuery(slug));
  const { data: setup } = useSuspenseQuery(setupQuery(slug));
  const queryClient = useQueryClient();
  const save = useServerFn(updateSalonSetting);
  const mutation = useMutation({
    mutationFn: (change: SettingsChange) => save({ data: { slug, change } }),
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
        queryClient.invalidateQueries({ queryKey: ["panel", "settings", slug] }),
        queryClient.invalidateQueries({ queryKey: ["catalog", slug] }),
        queryClient.invalidateQueries({ queryKey: ["panel", "setup", slug] }),
      ]),
  });

  if (!settings) return <NoAccess />;
  const { salon, lines, services, specialists } = settings;
  const saving = mutation.isPending;
  const detailDisabled = saving || !salon.parallelEnabled;

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10" data-saving={saving}>
      <BackLink />
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold">تنظیمات سالن</h1>
          <p className="mt-1 truncate text-muted-foreground">{salon.name}</p>
        </div>
        <Link
          to="/panel/$slug/bookings"
          params={{ slug: salon.slug }}
          className="col-span-2 inline-flex w-fit items-center rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
        >
          نوبت‌های سالن
        </Link>
        <Link
          to="/panel/$slug/hours"
          params={{ slug: salon.slug }}
          className="col-span-2 inline-flex w-fit items-center rounded-full border px-4 py-2 text-sm font-bold"
        >
          ساعات کاری و تعطیلات سالن
        </Link>
        <Link
          to="/panel/$slug/members"
          params={{ slug: salon.slug }}
          className="col-span-2 inline-flex w-fit items-center rounded-full border px-4 py-2 text-sm font-bold"
        >
          اعضای سالن و دعوت‌ها
        </Link>
        <Link
          to="/panel/$slug/catalog"
          params={{ slug: salon.slug }}
          className="col-span-2 inline-flex w-fit items-center rounded-full border px-4 py-2 text-sm font-bold"
        >
          خدمات سالن
        </Link>
        <Link
          to="/panel/$slug/prices"
          params={{ slug: salon.slug }}
          className="col-span-2 inline-flex w-fit items-center rounded-full border px-4 py-2 text-sm font-bold"
        >
          قیمت‌ها و مدت خدمات
        </Link>
        <Link
          to="/panel/$slug/staff"
          params={{ slug: salon.slug }}
          className="col-span-2 inline-flex w-fit items-center rounded-full border px-4 py-2 text-sm font-bold"
        >
          متخصص‌ها
        </Link>
        <Link
          to="/salon/$slug"
          params={{ slug: salon.slug }}
          className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-primary"
        >
          صفحه رزرو مشتری
          <ExternalLink className="size-4" />
        </Link>
      </div>

      {setup && <SetupDashboard plan={setup} slug={slug} />}

      <section className="mt-8 rounded-2xl border bg-card px-5">
        <div className="divide-y">
          <ToggleRow
            id="salon-parallel"
            title="خدمات هم‌زمان"
            hint="روشن: خدماتی که اجازه دارند می‌توانند هم‌زمان نزد دو متخصص انجام شوند. خاموش: همه خدمات هر مشتری پشت‌سرهم چیده می‌شود."
            checked={salon.parallelEnabled}
            disabled={saving}
            onChange={(value) =>
              mutation.mutate({ target: "salon", field: "parallelEnabled", value })
            }
          />
          <ToggleRow
            id="salon-durations"
            title="نمایش مدت خدمات به مشتری"
            hint="خاموش: مشتری فقط ساعت شروع و پایان تقریبی مراجعه را می‌بیند."
            checked={salon.showDurations}
            disabled={saving}
            onChange={(value) =>
              mutation.mutate({ target: "salon", field: "showDurations", value })
            }
          />
        </div>
      </section>

      <section className="mt-8" aria-labelledby="services-heading">
        <h2 id="services-heading" className="text-lg font-bold">
          خدماتی که می‌توانند هم‌زمان انجام شوند
        </h2>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">
          {salon.parallelEnabled
            ? "دو خدمت فقط وقتی هم‌زمان می‌شوند که هر دو روشن باشند و روی بخش‌های متفاوتی انجام شوند."
            : "خدمات هم‌زمان برای کل سالن خاموش است؛ این انتخاب‌ها تا روشن‌شدن آن اثری ندارند."}
        </p>
        {lines.map((line) => {
          const items = services.filter((s) => s.lineId === line.id);
          if (items.length === 0) return null;
          return (
            <div key={line.id} className="mt-4 rounded-2xl border bg-card px-5">
              <p className="pt-4 text-sm font-bold text-primary">{line.name}</p>
              <div className="divide-y">
                {items.map((service) => (
                  <ToggleRow
                    key={service.id}
                    id={`service-${service.id}`}
                    title={service.name}
                    checked={service.parallel}
                    disabled={detailDisabled}
                    onChange={(value) =>
                      mutation.mutate({ target: "service", id: service.id, value })
                    }
                  />
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <section className="mt-8" aria-labelledby="specialists-heading">
        <h2 id="specialists-heading" className="text-lg font-bold">
          متخصصانی که هم‌زمان با همکار کار می‌کنند
        </h2>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">
          متخصصی که خاموش باشد هیچ‌وقت هم‌زمان با متخصص دیگری روی یک مشتری کار نمی‌کند.
        </p>
        <div className="mt-4 divide-y rounded-2xl border bg-card px-5">
          {specialists.map((specialist) => (
            <ToggleRow
              key={specialist.id}
              id={`specialist-${specialist.id}`}
              title={specialist.name}
              hint={specialist.title}
              checked={specialist.parallel}
              disabled={detailDisabled}
              onChange={(value) =>
                mutation.mutate({ target: "specialist", id: specialist.id, value })
              }
            />
          ))}
        </div>
      </section>
    </main>
  );
}
