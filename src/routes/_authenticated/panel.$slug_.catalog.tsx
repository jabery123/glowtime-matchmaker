import { useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { getSalonCatalog, updateCatalog } from "@/lib/panel.functions";
import type { CatalogChange } from "@/lib/panel.server";
import { cleanName, ZONES, type Zone } from "@/lib/catalog-rules";
import { offerProblem, parseWholeNumber } from "@/lib/offer-rules";

const catalogQuery = (slug: string) =>
  queryOptions({
    queryKey: ["panel", "catalog", slug],
    queryFn: () => getSalonCatalog({ data: { slug } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/catalog")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(catalogQuery(params.slug)),
  head: () => ({
    meta: [
      { title: "خدمات و متخصصان | SalonOS" },
      { name: "description", content: "لاین‌ها، خدمات و متخصصان سالن در SalonOS." },
      { property: "og:title", content: "خدمات و متخصصان | SalonOS" },
      { property: "og:description", content: "لاین‌ها، خدمات و متخصصان سالن در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CatalogPage,
  errorComponent: CatalogError,
  notFoundComponent: () => <NoAccess />,
});

const ZONE_LABELS: Record<Zone, string> = {
  hair: "مو",
  face: "صورت",
  hands: "دست",
  feet: "پا",
  body: "بدن",
};
const isZone = (value: string): value is Zone => (ZONES as readonly string[]).includes(value);

const input = "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base";
const primaryButton =
  "shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40";
const NAME_ERROR = "نام را بنویسید (حداکثر ۶۰ حرف).";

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

function CatalogError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">این صفحه باز نشد</h1>
      <button
        onClick={() => {
          void router.invalidate();
          reset();
        }}
        className={`mt-6 ${primaryButton}`}
      >
        تلاش دوباره
      </button>
    </main>
  );
}

/** Sends one change and refreshes every screen that shows the salon's services and specialists. */
function useCatalogChange(slug: string) {
  const queryClient = useQueryClient();
  const save = useServerFn(updateCatalog);
  return useMutation({
    mutationFn: (change: CatalogChange) => save({ data: { slug, change } }),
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
        queryClient.invalidateQueries({ queryKey: ["panel"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog", slug] }),
        queryClient.invalidateQueries({ queryKey: ["suggestions", slug] }),
      ]),
  });
}
type Change = ReturnType<typeof useCatalogChange>;

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="mt-2 text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

function ActiveSwitch({
  label,
  active,
  disabled,
  onChange,
}: {
  label: string;
  active: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="inline-flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      {active ? "فعال" : "غیرفعال"}
      <Switch
        dir="ltr"
        aria-label={label}
        checked={active}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </label>
  );
}

function ZoneSelect({ value, onChange }: { value: Zone; onChange: (zone: Zone) => void }) {
  return (
    <select
      aria-label="ناحیه کار"
      value={value}
      onChange={(event) => {
        if (isZone(event.target.value)) onChange(event.target.value);
      }}
      className="shrink-0 rounded-xl border bg-background px-2 py-2 text-sm"
    >
      {ZONES.map((zone) => (
        <option key={zone} value={zone}>
          {ZONE_LABELS[zone]}
        </option>
      ))}
    </select>
  );
}

type Service = { id: string; name: string; zone: string; active: boolean };
type Line = { id: string; name: string; active: boolean; services: Service[] };
type Specialist = {
  id: string;
  name: string;
  title: string;
  active: boolean;
  offers: { id: string; serviceId: string }[];
};

function ServiceRow({ service, change }: { service: Service; change: Change }) {
  const savedZone: Zone = isZone(service.zone) ? service.zone : "body";
  const [name, setName] = useState(service.name);
  const [zone, setZone] = useState<Zone>(savedZone);
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = name !== service.name || zone !== savedZone;
  return (
    <form
      data-testid="service"
      className={`py-3 ${service.active ? "" : "opacity-60"}`}
      onSubmit={(event) => {
        event.preventDefault();
        const clean = cleanName(name);
        setProblem(clean ? null : NAME_ERROR);
        if (clean)
          change.mutate({
            kind: "updateService",
            id: service.id,
            name: clean,
            zone,
            active: service.active,
          });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="نام خدمت"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={`${input} flex-1 basis-40`}
        />
        <ZoneSelect value={zone} onChange={setZone} />
        {dirty && (
          <button type="submit" disabled={change.isPending} className={primaryButton}>
            ذخیره
          </button>
        )}
        <ActiveSwitch
          label={`فعال بودن ${service.name}`}
          active={service.active}
          disabled={change.isPending}
          onChange={(next) =>
            change.mutate({
              kind: "updateService",
              id: service.id,
              name: service.name,
              zone: savedZone,
              active: next,
            })
          }
        />
      </div>
      <Problem text={problem} />
    </form>
  );
}

/** A one-line "name + add" form; `extra` adds fields between the name and the button. */
function AddForm({
  label,
  placeholder,
  pending,
  extra,
  onAdd,
}: {
  label: string;
  placeholder: string;
  pending: boolean;
  extra?: ReactNode;
  onAdd: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="mt-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        const clean = cleanName(name);
        setProblem(clean ? null : NAME_ERROR);
        if (!clean) return;
        onAdd(clean);
        setName("");
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label={label}
          placeholder={placeholder}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={`${input} flex-1 basis-40`}
        />
        {extra}
        <button type="submit" disabled={pending} className={primaryButton}>
          افزودن
        </button>
      </div>
      <Problem text={problem} />
    </form>
  );
}

function LineCard({ line, change }: { line: Line; change: Change }) {
  const [name, setName] = useState(line.name);
  const [newZone, setNewZone] = useState<Zone>("hair");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section data-testid="line" className="mt-4 rounded-2xl border bg-card p-5">
      <form
        className={`flex flex-wrap items-center gap-2 ${line.active ? "" : "opacity-60"}`}
        onSubmit={(event) => {
          event.preventDefault();
          const clean = cleanName(name);
          setProblem(clean ? null : NAME_ERROR);
          if (clean)
            change.mutate({ kind: "updateLine", id: line.id, name: clean, active: line.active });
        }}
      >
        <input
          aria-label="نام لاین"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={`${input} flex-1 basis-40 font-bold`}
        />
        {name !== line.name && (
          <button type="submit" disabled={change.isPending} className={primaryButton}>
            ذخیره
          </button>
        )}
        <ActiveSwitch
          label={`فعال بودن لاین ${line.name}`}
          active={line.active}
          disabled={change.isPending}
          onChange={(next) =>
            change.mutate({ kind: "updateLine", id: line.id, name: line.name, active: next })
          }
        />
      </form>
      <Problem text={problem} />
      {!line.active && (
        <p className="mt-2 text-xs text-muted-foreground">
          این لاین غیرفعال است و خدمات آن به مشتری نشان داده نمی‌شود.
        </p>
      )}
      <div className="mt-2 divide-y">
        {line.services.map((service) => (
          <ServiceRow
            key={`${service.id}-${service.name}-${service.zone}`}
            service={service}
            change={change}
          />
        ))}
      </div>
      <AddForm
        label={`خدمت تازه در ${line.name}`}
        placeholder="نام خدمت تازه"
        pending={change.isPending}
        extra={<ZoneSelect value={newZone} onChange={setNewZone} />}
        onAdd={(clean) =>
          change.mutate({ kind: "addService", lineId: line.id, name: clean, zone: newZone })
        }
      />
    </section>
  );
}

function AddOffer({
  specialist,
  services,
  change,
}: {
  specialist: Specialist;
  services: Service[];
  change: Change;
}) {
  const offered = new Set(specialist.offers.map((o) => o.serviceId));
  const choices = services.filter((s) => !offered.has(s.id));
  const [serviceId, setServiceId] = useState("");
  const [duration, setDuration] = useState("");
  const [price, setPrice] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  if (choices.length === 0) return null;
  return (
    <form
      className="mt-4 rounded-xl bg-secondary p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const values = {
          duration: parseWholeNumber(duration) ?? Number.NaN,
          cleanup: 0,
          price: parseWholeNumber(price) ?? Number.NaN,
        };
        const bad = !serviceId
          ? "خدمت را انتخاب کنید."
          : offerProblem(values)
            ? "مدت (دقیقه) و قیمت (تومان) را به عدد بنویسید."
            : null;
        setProblem(bad);
        if (bad) return;
        change.mutate({ kind: "addOffer", specialistId: specialist.id, serviceId, ...values });
        setServiceId("");
        setDuration("");
        setPrice("");
      }}
    >
      <p className="text-xs font-bold text-muted-foreground">افزودن خدمت به این متخصص</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
        <select
          aria-label={`خدمت تازه برای ${specialist.name}`}
          value={serviceId}
          onChange={(event) => setServiceId(event.target.value)}
          className={`${input} col-span-2 sm:col-span-1`}
        >
          <option value="">انتخاب خدمت</option>
          {choices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          aria-label="مدت به دقیقه"
          placeholder="مدت (دقیقه)"
          dir="ltr"
          inputMode="numeric"
          value={duration}
          onChange={(event) => setDuration(event.target.value)}
          className={input}
        />
        <input
          aria-label="قیمت به تومان"
          placeholder="قیمت (تومان)"
          dir="ltr"
          inputMode="numeric"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          className={input}
        />
        <button
          type="submit"
          disabled={change.isPending}
          className={`${primaryButton} col-span-2 sm:col-span-1`}
        >
          افزودن
        </button>
      </div>
      <Problem text={problem} />
    </form>
  );
}

function SpecialistCard({
  specialist,
  services,
  change,
}: {
  specialist: Specialist;
  services: Service[];
  change: Change;
}) {
  const [name, setName] = useState(specialist.name);
  const [title, setTitle] = useState(specialist.title);
  const [problem, setProblem] = useState<string | null>(null);
  const names = new Map(services.map((s) => [s.id, s.name]));
  const dirty = name !== specialist.name || title !== specialist.title;
  return (
    <section data-testid="specialist" className="mt-4 rounded-2xl border bg-card p-5">
      <form
        className={`flex flex-wrap items-center gap-2 ${specialist.active ? "" : "opacity-60"}`}
        onSubmit={(event) => {
          event.preventDefault();
          const clean = cleanName(name);
          const bad = !clean || title.trim().length > 60;
          setProblem(bad ? "نام را بنویسید؛ نام و عنوان هر کدام حداکثر ۶۰ حرف." : null);
          if (clean && !bad)
            change.mutate({
              kind: "updateSpecialist",
              id: specialist.id,
              name: clean,
              title: title.trim(),
              active: specialist.active,
            });
        }}
      >
        <input
          aria-label="نام متخصص"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={`${input} flex-1 basis-32 font-bold`}
        />
        <input
          aria-label="عنوان متخصص"
          placeholder="عنوان (مثلاً رنگ‌کار)"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={`${input} flex-1 basis-32`}
        />
        {dirty && (
          <button type="submit" disabled={change.isPending} className={primaryButton}>
            ذخیره
          </button>
        )}
        <ActiveSwitch
          label={`فعال بودن ${specialist.name}`}
          active={specialist.active}
          disabled={change.isPending}
          onChange={(next) =>
            change.mutate({
              kind: "updateSpecialist",
              id: specialist.id,
              name: specialist.name,
              title: specialist.title,
              active: next,
            })
          }
        />
      </form>
      <Problem text={problem} />
      {specialist.offers.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          هنوز خدمتی برای این متخصص ثبت نشده است؛ تا خدمتی نداشته باشد مشتری او را نمی‌بیند.
        </p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {specialist.offers.map((offer) => {
            const service = names.get(offer.serviceId);
            return service ? (
              <li
                key={offer.id}
                className="inline-flex items-center gap-1 rounded-full bg-secondary py-1 pe-1 ps-3 text-sm"
              >
                {service}
                <button
                  type="button"
                  aria-label={`حذف ${service} از خدمات ${specialist.name}`}
                  disabled={change.isPending}
                  onClick={() => {
                    if (window.confirm(`«${service}» از خدمات ${specialist.name} برداشته شود؟`))
                      change.mutate({ kind: "removeOffer", offerId: offer.id });
                  }}
                  className="rounded-full p-1.5 text-muted-foreground hover:text-destructive"
                >
                  <X className="size-4" />
                </button>
              </li>
            ) : null;
          })}
        </ul>
      )}
      <AddOffer specialist={specialist} services={services} change={change} />
    </section>
  );
}

function CatalogPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(catalogQuery(slug));
  const change = useCatalogChange(slug);
  const [newTitle, setNewTitle] = useState("");
  if (!data) return <NoAccess />;
  const liveServices = data.lines
    .filter((line) => line.active)
    .flatMap((line) => line.services.filter((service) => service.active));

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <BackLink />
      <h1 className="mt-4 text-2xl font-extrabold">خدمات و متخصصان</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      <p className="mt-4 text-sm leading-7 text-muted-foreground">
        چیزی حذف نمی‌شود؛ هر مورد را که غیرفعال کنید دیگر به مشتری نشان داده نمی‌شود ولی نوبت‌های
        ثبت‌شده سر جایشان می‌مانند. «ناحیه کار» برای خدمات هم‌زمان است: دو خدمت فقط وقتی هم‌زمان
        انجام می‌شوند که ناحیه‌شان فرق کند.
      </p>

      <h2 className="mt-10 text-lg font-bold">لاین‌ها و خدمات</h2>
      {data.lines.map((line) => (
        <LineCard key={`${line.id}-${line.name}`} line={line} change={change} />
      ))}
      <AddForm
        label="لاین تازه"
        placeholder="نام لاین تازه (مثلاً مژه)"
        pending={change.isPending}
        onAdd={(clean) => change.mutate({ kind: "addLine", name: clean })}
      />

      <h2 className="mt-12 text-lg font-bold">متخصصان</h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">
        مدت و قیمت هر خدمت را بعداً از{" "}
        <Link to="/panel/$slug/prices" params={{ slug }} className="font-bold text-primary">
          قیمت و مدت خدمات
        </Link>{" "}
        می‌توانید عوض کنید.
      </p>
      {data.specialists.map((specialist) => (
        <SpecialistCard
          key={`${specialist.id}-${specialist.name}-${specialist.title}`}
          specialist={specialist}
          services={liveServices}
          change={change}
        />
      ))}
      <AddForm
        label="متخصص تازه"
        placeholder="نام متخصص تازه"
        pending={change.isPending}
        extra={
          <input
            aria-label="عنوان متخصص تازه"
            placeholder="عنوان"
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            className={`${input} flex-1 basis-32`}
          />
        }
        onAdd={(clean) => {
          change.mutate({
            kind: "addSpecialist",
            name: clean,
            title: newTitle.trim().slice(0, 60),
          });
          setNewTitle("");
        }}
      />
    </main>
  );
}
