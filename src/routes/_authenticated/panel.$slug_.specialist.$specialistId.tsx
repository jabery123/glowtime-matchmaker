import { useState } from "react";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  MonthCalendar,
  WEEK,
  WindowsEditor,
  windowsText,
  type CellInfo,
} from "@/components/panel/ScheduleParts";
import { cleanName, ZONES, type Zone } from "@/lib/catalog-rules";
import { clock, faNumber, jalaliLong, minutesText, tehranToday, toman } from "@/lib/format";
import { OFFER_LIMITS, offerProblem, parseWholeNumber, type OfferField } from "@/lib/offer-rules";
import {
  DAY_MINUTES,
  isValidDay,
  dayPlan,
  jalaliMonth,
  otherMonth,
  REASON_MAX,
  timeOffProblem,
  workMinutes,
  type Window,
} from "@/lib/schedule-rules";
import { getWorkspace, updateWorkspace } from "@/lib/staff.functions";
import type { StaffResult, WorkspaceChange } from "@/lib/staff-changes";
import { cn } from "@/lib/utils";

const TABS = { services: "خدمات", hours: "ساعات کاری", off: "مرخصی و عدم حضور" } as const;
type Tab = keyof typeof TABS;
const isTab = (v: unknown): v is Tab => typeof v === "string" && v in TABS;

const workspaceQuery = (slug: string, specialistId: string, month: string) => {
  const grid = jalaliMonth(month);
  return queryOptions({
    queryKey: ["panel", "workspace", slug, specialistId, grid.first],
    queryFn: () =>
      getWorkspace({
        data: { slug, specialistId, from: grid.first, to: grid.last, today: tehranToday() },
      }),
  });
};

export const Route = createFileRoute("/_authenticated/panel/$slug_/specialist/$specialistId")({
  validateSearch: (search): { month?: string; tab?: Tab } => {
    const month = search["month"];
    const tab = search["tab"];
    return {
      ...(typeof month === "string" && isValidDay(month) ? { month } : {}),
      ...(isTab(tab) ? { tab } : {}),
    };
  },
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: ({ context, params, deps }) =>
    context.queryClient.ensureQueryData(
      workspaceQuery(params.slug, params.specialistId, deps.month ?? tehranToday()),
    ),
  head: () => ({
    meta: [
      { title: "برنامه و خدمات متخصص | SalonOS" },
      { name: "description", content: "خدمات، ساعات کاری و مرخصی‌های متخصص در SalonOS." },
      { property: "og:title", content: "برنامه و خدمات متخصص | SalonOS" },
      { property: "og:description", content: "خدمات، ساعات کاری و مرخصی‌های متخصص در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WorkspacePage,
  errorComponent: WorkspaceError,
  notFoundComponent: () => <NoAccess />,
});

type Workspace = NonNullable<Awaited<ReturnType<typeof getWorkspace>>>;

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
const card = "rounded-2xl border bg-card p-5";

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
      <h1 className="text-xl font-bold">به این بخش دسترسی ندارید</h1>
      <p className="text-sm leading-7 text-muted-foreground">
        فقط مدیر سالن و خود متخصص (با ایمیلی که مدیر برایش ثبت کرده) این صفحه را می‌بینند.
      </p>
      <BackLink />
    </main>
  );
}

function WorkspaceError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">این صفحه باز نشد</h1>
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

const RESULT_ERROR: Record<Exclude<StaffResult, { ok: true }>["reason"], string> = {
  forbidden: "اجازه این تغییر را ندارید",
  invalid: "مقدارها درست نیست یا بیرون از ساعات کاری سالن است. دوباره بررسی کنید.",
  taken: "با ساعت یا مورد دیگری تداخل دارد.",
  failed: "ذخیره نشد. دوباره تلاش کنید.",
  no_account: "حسابی با این شماره پیدا نشد.",
};

/** One mutation for every change on this page; it refreshes the workspace and the customer suggestions. */
function useChange(slug: string, specialistId: string) {
  const queryClient = useQueryClient();
  const save = useServerFn(updateWorkspace);
  return useMutation({
    mutationFn: (change: WorkspaceChange) => save({ data: { slug, specialistId, change } }),
    onSuccess: (result) => {
      if (result.ok) toast.success("ذخیره شد");
      else toast.error(RESULT_ERROR[result.reason]);
    },
    onError: () => toast.error(RESULT_ERROR.failed),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["panel", "workspace", slug, specialistId] }),
        queryClient.invalidateQueries({ queryKey: ["panel", "offers", slug] }),
        queryClient.invalidateQueries({ queryKey: ["catalog", slug] }),
        queryClient.invalidateQueries({ queryKey: ["suggestions", slug] }),
      ]),
  });
}

function WorkspacePage() {
  const { slug, specialistId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const month = search.month ?? tehranToday();
  const tab: Tab = search.tab ?? "services";
  const { data } = useSuspenseQuery(workspaceQuery(slug, specialistId, month));
  if (!data) return <NoAccess />;

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <BackLink />
      <h1 className="mt-4 text-2xl font-extrabold">
        {data.specialist.name}
        {data.specialist.title && (
          <span className="ms-2 text-base font-normal text-muted-foreground">
            {data.specialist.title}
          </span>
        )}
      </h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      {data.role === "specialist" && !Object.values(data.can).some(Boolean) && (
        <p className="mt-4 rounded-2xl bg-secondary p-4 text-sm leading-7 text-muted-foreground">
          مدیر سالن هنوز اجازه تغییر به شما نداده است؛ فقط می‌توانید برنامه خود را ببینید.
        </p>
      )}

      <nav className="mt-6 flex gap-2 overflow-x-auto" aria-label="بخش‌ها">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? "page" : undefined}
            onClick={() =>
              void navigate({ search: (prev) => ({ ...prev, tab: key }), replace: true })
            }
            className={cn(
              "shrink-0 rounded-full border px-4 py-2 text-sm font-bold",
              tab === key && "border-primary bg-primary text-primary-foreground",
            )}
          >
            {TABS[key]}
          </button>
        ))}
      </nav>

      {tab === "services" && <ServicesTab slug={slug} data={data} />}
      {tab === "hours" && (
        <HoursTab
          slug={slug}
          data={data}
          month={month}
          onMonth={(m) =>
            void navigate({ search: (prev) => ({ ...prev, month: m }), replace: true })
          }
        />
      )}
      {tab === "off" && (
        <TimeOffTab
          slug={slug}
          data={data}
          month={month}
          onMonth={(m) =>
            void navigate({ search: (prev) => ({ ...prev, month: m }), replace: true })
          }
        />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------------------------

const FIELDS: { key: OfferField; label: string; error: string }[] = [
  {
    key: "duration",
    label: "مدت انجام (دقیقه)",
    error: `مدت باید بین ${faNumber(OFFER_LIMITS.duration.min)} تا ${faNumber(OFFER_LIMITS.duration.max)} دقیقه باشد.`,
  },
  {
    key: "cleanup",
    label: "تمیزکاری یا استراحت بعد از کار (دقیقه)",
    error: `تمیزکاری یا استراحت باید بین ${faNumber(OFFER_LIMITS.cleanup.min)} تا ${faNumber(OFFER_LIMITS.cleanup.max)} دقیقه باشد.`,
  },
  { key: "price", label: "قیمت (تومان)", error: "قیمت را به عدد و بدون اعشار بنویسید." },
];

type OfferDraft = { duration: string; cleanup: string; price: string; stationId: string };

function readOffer(draft: OfferDraft): {
  values: { duration: number; cleanup: number; price: number };
  error: string | null;
} {
  const values = {
    duration: parseWholeNumber(draft.duration) ?? Number.NaN,
    cleanup: parseWholeNumber(draft.cleanup) ?? Number.NaN,
    price: parseWholeNumber(draft.price) ?? Number.NaN,
  };
  const bad = offerProblem(values);
  return { values, error: bad ? (FIELDS.find((f) => f.key === bad)?.error ?? null) : null };
}

function OfferFields({
  id,
  draft,
  setDraft,
  stations,
  disabled,
}: {
  id: string;
  draft: OfferDraft;
  setDraft: (next: OfferDraft) => void;
  stations: Workspace["stations"];
  disabled: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end">
      {FIELDS.map((field) => (
        <div
          key={field.key}
          className={field.key === "price" ? "col-span-2 min-w-0 sm:col-span-1" : "min-w-0"}
        >
          <label htmlFor={`${id}-${field.key}`} className="block text-xs text-muted-foreground">
            {field.label}
          </label>
          <input
            id={`${id}-${field.key}`}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            disabled={disabled}
            value={draft[field.key]}
            onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })}
            className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-base font-bold tabular-nums"
          />
        </div>
      ))}
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <label htmlFor={`${id}-station`} className="block text-xs text-muted-foreground">
          صندلی یا جایگاه
        </label>
        <select
          id={`${id}-station`}
          disabled={disabled}
          value={draft.stationId}
          onChange={(e) => setDraft({ ...draft, stationId: e.target.value })}
          className="mt-1 w-full rounded-xl border bg-background px-2 py-2 text-sm"
        >
          <option value="">لازم نیست</option>
          {stations
            .filter((s) => s.active || s.id === draft.stationId)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </div>
    </div>
  );
}

function ServiceRow({
  slug,
  data,
  service,
}: {
  slug: string;
  data: Workspace;
  service: Workspace["services"][number];
}) {
  const offer = data.offers.find((o) => o.serviceId === service.id);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<OfferDraft>({
    duration: String(offer?.duration ?? 30),
    cleanup: String(offer?.cleanup ?? 0),
    price: String(offer?.price ?? ""),
    stationId: offer?.stationId ?? "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChange(slug, data.specialist.id);
  const editable = data.can.services;

  if (!offer && !open) {
    return (
      <div className="flex items-center justify-between gap-3 py-3">
        <p className="min-w-0 truncate text-muted-foreground">{service.name}</p>
        {editable && service.active && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold"
          >
            انجام می‌دهم
          </button>
        )}
      </div>
    );
  }

  return (
    <form
      className="py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const { values, error } = readOffer(draft);
        setProblem(error);
        if (!error)
          change.mutate(
            {
              kind: "setOffer",
              serviceId: service.id,
              ...values,
              stationId: draft.stationId || null,
            },
            { onSuccess: (r) => r.ok && setOpen(false) },
          );
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-bold">{service.name}</p>
        {offer && editable && (
          <button
            type="button"
            disabled={change.isPending}
            onClick={() => change.mutate({ kind: "removeOffer", offerId: offer.id })}
            className="shrink-0 text-sm text-destructive disabled:opacity-40"
          >
            دیگر انجام نمی‌دهم
          </button>
        )}
      </div>
      {offer && !editable ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {minutesText(offer.duration)} · تمیزکاری {minutesText(offer.cleanup)} ·{" "}
          {toman(offer.price)}
          {offer.stationId &&
            ` · ${data.stations.find((s) => s.id === offer.stationId)?.name ?? ""}`}
        </p>
      ) : (
        <>
          <div className="mt-3">
            <OfferFields
              id={service.id}
              draft={draft}
              setDraft={setDraft}
              stations={data.stations}
              disabled={!editable}
            />
          </div>
          <div className="mt-3 flex gap-2">
            <button type="submit" disabled={change.isPending} className={primaryButton}>
              ذخیره
            </button>
            {!offer && (
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full border px-4 py-2 text-sm"
              >
                انصراف
              </button>
            )}
          </div>
        </>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}

function DefineService({ slug, data }: { slug: string; data: Workspace }) {
  const activeLines = data.lines.filter((l) => l.active);
  const [lineId, setLineId] = useState(activeLines[0]?.id ?? "new");
  const [newLine, setNewLine] = useState("");
  const [name, setName] = useState("");
  const [zone, setZone] = useState<Zone>("hair");
  const [draft, setDraft] = useState<OfferDraft>({
    duration: "30",
    cleanup: "0",
    price: "",
    stationId: "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChange(slug, data.specialist.id);

  return (
    <form
      className={cn(card, "mt-6")}
      onSubmit={(e) => {
        e.preventDefault();
        const cleanService = cleanName(name);
        const cleanLine = lineId === "new" ? cleanName(newLine) : null;
        if (!cleanService || (lineId === "new" && !cleanLine)) {
          setProblem("نام را بنویسید (حداکثر ۶۰ حرف).");
          return;
        }
        const { values, error } = readOffer(draft);
        setProblem(error);
        if (error) return;
        change.mutate(
          {
            kind: "defineService",
            lineId: lineId === "new" ? null : lineId,
            newLine: cleanLine,
            name: cleanService,
            zone,
            ...values,
            stationId: draft.stationId || null,
          },
          {
            onSuccess: (r) => {
              if (r.ok) {
                setName("");
                setNewLine("");
              }
            },
          },
        );
      }}
    >
      <h3 className="font-bold">تعریف خدمت تازه</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        خدمتی که در فهرست سالن نیست؛ برای خودتان هم ثبت می‌شود.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted-foreground">
          لاین
          <select
            value={lineId}
            onChange={(e) => setLineId(e.target.value)}
            className={cn(input, "mt-1 text-sm")}
          >
            {activeLines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
            <option value="new">لاین تازه…</option>
          </select>
        </label>
        {lineId === "new" && (
          <label className="text-xs text-muted-foreground">
            نام لاین تازه
            <input
              value={newLine}
              onChange={(e) => setNewLine(e.target.value)}
              className={cn(input, "mt-1")}
            />
          </label>
        )}
        <label className="text-xs text-muted-foreground">
          نام خدمت
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={cn(input, "mt-1")}
          />
        </label>
        <label className="text-xs text-muted-foreground">
          ناحیه کار
          <select
            value={zone}
            onChange={(e) => isZone(e.target.value) && setZone(e.target.value)}
            className={cn(input, "mt-1 text-sm")}
          >
            {ZONES.map((z) => (
              <option key={z} value={z}>
                {ZONE_LABELS[z]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-3">
        <OfferFields
          id="new-service"
          draft={draft}
          setDraft={setDraft}
          stations={data.stations}
          disabled={false}
        />
      </div>
      <button type="submit" disabled={change.isPending} className={cn(primaryButton, "mt-3")}>
        افزودن خدمت
      </button>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}

function AddStation({ slug, data }: { slug: string; data: Workspace }) {
  const [name, setName] = useState("");
  const [lineId, setLineId] = useState("");
  const change = useChange(slug, data.specialist.id);
  return (
    <form
      className={cn(card, "mt-4")}
      onSubmit={(e) => {
        e.preventDefault();
        const clean = cleanName(name);
        if (!clean) {
          toast.error("نام صندلی یا جایگاه را بنویسید.");
          return;
        }
        change.mutate(
          { kind: "addStation", name: clean, lineId: lineId || null },
          { onSuccess: (r) => r.ok && setName("") },
        );
      }}
    >
      <h3 className="font-bold">صندلی یا جایگاه تازه</h3>
      <p className="mt-1 text-sm text-muted-foreground">مثلاً «صندلی ۲ رنگ» یا «تخت اپیلاسیون».</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          aria-label="نام جایگاه"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={cn(input, "flex-1")}
        />
        <select
          aria-label="لاین"
          value={lineId}
          onChange={(e) => setLineId(e.target.value)}
          className="rounded-xl border bg-background px-2 py-2 text-sm"
        >
          <option value="">همه لاین‌ها</option>
          {data.lines
            .filter((l) => l.active)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
        <button type="submit" disabled={change.isPending} className={primaryButton}>
          افزودن
        </button>
      </div>
    </form>
  );
}

function ServicesTab({ slug, data }: { slug: string; data: Workspace }) {
  return (
    <section className="mt-6" aria-label="خدمات">
      <p className="text-sm leading-7 text-muted-foreground">
        خدمت‌هایی را که انجام می‌دهید انتخاب کنید و برای هر کدام مدت، زمان تمیزکاری یا استراحت بعد
        از کار، قیمت و در صورت نیاز صندلی یا جایگاه را بنویسید. تغییرها فقط روی نوبت‌های تازه اثر
        دارد.
      </p>
      {data.lines
        .filter(
          (l) =>
            l.active ||
            data.services.some(
              (s) => s.lineId === l.id && data.offers.some((o) => o.serviceId === s.id),
            ),
        )
        .map((line) => {
          const services = data.services.filter(
            (s) =>
              s.lineId === line.id && (s.active || data.offers.some((o) => o.serviceId === s.id)),
          );
          if (services.length === 0) return null;
          return (
            <div key={line.id} className="mt-6">
              <h2 className="text-lg font-bold">{line.name}</h2>
              <div className="mt-2 divide-y rounded-2xl border bg-card px-5">
                {services.map((s) => (
                  <ServiceRow
                    key={`${s.id}-${data.offers.find((o) => o.serviceId === s.id)?.price ?? "none"}`}
                    slug={slug}
                    data={data}
                    service={s}
                  />
                ))}
              </div>
            </div>
          );
        })}
      {data.can.define && data.can.services && <DefineService slug={slug} data={data} />}
      {data.can.define && <AddStation slug={slug} data={data} />}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Working hours: weekly table + monthly calendar with per-date hours
// ---------------------------------------------------------------------------------------------

function cellInfo(data: Workspace, day: string): CellInfo {
  const plan = dayPlan(day, data.weekly, data.dated, data.monthOff);
  if (plan.kind === "closed")
    return {
      tone: plan.off.length > 0 ? "off" : "closed",
      text: plan.off.length > 0 ? "مرخصی" : "تعطیل",
    };
  const text =
    plan.windows.length === 1 && plan.windows[0]
      ? `${clock(plan.windows[0].start)}–${clock(plan.windows[0].end)}`
      : `${faNumber(plan.windows.length)} بازه`;
  if (plan.off.length > 0) return { tone: "off", text: `${text} · غیبت` };
  return { tone: plan.kind === "date" ? "date" : "work", text };
}

function HoursTab({
  slug,
  data,
  month,
  onMonth,
}: {
  slug: string;
  data: Workspace;
  month: string;
  onMonth: (month: string) => void;
}) {
  const change = useChange(slug, data.specialist.id);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const editable = data.can.schedule;
  const grid = jalaliMonth(month);
  const monthMinutes = grid.days.reduce(
    (sum, day) => sum + workMinutes(dayPlan(day, data.weekly, data.dated, data.monthOff)),
    0,
  );
  const picked = [...selected].sort();
  const firstPicked = picked[0];
  const pickedPlan = firstPicked
    ? dayPlan(firstPicked, data.weekly, data.dated, data.monthOff)
    : null;

  return (
    <section className="mt-6" aria-label="ساعات کاری">
      <h2 className="text-lg font-bold">برنامه هفتگی</h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">
        ساعت‌های معمول هر روز هفته. اگر روزی بین کار استراحت دارید، دو بازه بنویسید (مثلاً ۹ تا ۱۳ و
        ۱۵ تا ۲۰).
      </p>
      <div className="mt-3 divide-y rounded-2xl border bg-card px-5">
        {WEEK.map((d) => {
          const windows = data.weekly
            .filter((w) => w.weekday === d.weekday)
            .sort((a, b) => a.start - b.start);
          return (
            <div key={d.weekday} className="grid gap-2 py-4 sm:grid-cols-[6rem_1fr]">
              <p className="font-bold">{d.name}</p>
              <WindowsEditor
                key={windowsText(windows)}
                initial={windows}
                disabled={!editable}
                saving={change.isPending}
                onSave={(next) =>
                  change.mutate({ kind: "setWeekday", weekday: d.weekday, windows: next })
                }
              />
            </div>
          );
        })}
      </div>

      <h2 className="mt-8 text-lg font-bold">تقویم ماهانه</h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">
        روزهایی را که ساعتشان با برنامه هفتگی فرق دارد انتخاب کنید و ساعت همان روزها را بنویسید. جمع
        کار این ماه: {minutesText(monthMinutes)}.
      </p>
      <div className={cn(card, "mt-3")}>
        <MonthCalendar
          month={month}
          today={tehranToday()}
          selected={selected}
          info={(day) => cellInfo(data, day)}
          onPick={(day) =>
            setSelected((prev) => {
              const next = new Set(prev);
              if (next.has(day)) next.delete(day);
              else next.add(day);
              return next;
            })
          }
          onMonth={(dir) => {
            setSelected(new Set());
            onMonth(otherMonth(month, dir));
          }}
        />
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="size-3 rounded border bg-card" /> برنامه هفتگی
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-3 rounded border bg-primary/10" /> ساعت ویژه این روز
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-3 rounded border bg-destructive/10" /> مرخصی یا غیبت
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-3 rounded border bg-muted" /> تعطیل
          </span>
        </div>
      </div>

      {picked.length > 0 && pickedPlan && (
        <div className={cn(card, "mt-4")}>
          <p className="font-bold">
            {picked.length === 1 && firstPicked
              ? jalaliLong(firstPicked)
              : `${faNumber(picked.length)} روز انتخاب شده`}
          </p>
          {editable ? (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                ساعت کاری این {picked.length === 1 ? "روز" : "روزها"}:
              </p>
              <div className="mt-3">
                <WindowsEditor
                  key={picked.join(",")}
                  initial={pickedPlan.windows}
                  disabled={false}
                  saving={change.isPending}
                  allowEmpty={false}
                  saveLabel="ثبت برای روزهای انتخابی"
                  onSave={(windows) =>
                    change.mutate(
                      { kind: "setDays", days: picked, windows },
                      { onSuccess: (r) => r.ok && setSelected(new Set()) },
                    )
                  }
                />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={change.isPending}
                  onClick={() =>
                    change.mutate(
                      { kind: "clearDays", days: picked },
                      { onSuccess: (r) => r.ok && setSelected(new Set()) },
                    )
                  }
                  className="rounded-full border px-4 py-1.5 text-sm"
                >
                  برگشت به برنامه هفتگی
                </button>
                {data.can.timeOff && (
                  <DayOffButton
                    slug={slug}
                    data={data}
                    days={picked}
                    onDone={() => setSelected(new Set())}
                  />
                )}
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {pickedPlan.windows.length > 0 ? windowsText(pickedPlan.windows) : "بدون ساعت کاری"}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Marks the picked dates as whole-day absence, one time-off entry per run of consecutive dates. */
function DayOffButton({
  slug,
  data,
  days,
  onDone,
}: {
  slug: string;
  data: Workspace;
  days: string[];
  onDone: () => void;
}) {
  const change = useChange(slug, data.specialist.id);
  const runs: { from: string; to: string }[] = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    const next = last
      ? new Date(new Date(`${last.to}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)
      : null;
    if (last && next === day) last.to = day;
    else runs.push({ from: day, to: day });
  }
  return (
    <button
      type="button"
      disabled={change.isPending}
      onClick={async () => {
        for (const run of runs) {
          const result = await change.mutateAsync({
            kind: "addTimeOff",
            ...run,
            start: 0,
            end: DAY_MINUTES,
            reason: "",
          });
          if (!result.ok) return;
        }
        onDone();
      }}
      className="rounded-full border border-destructive/50 px-4 py-1.5 text-sm text-destructive"
    >
      ثبت مرخصی کامل روز
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// Time off
// ---------------------------------------------------------------------------------------------

const OFF_ERROR = {
  dates: "روز شروع و پایان را در تقویم انتخاب کنید.",
  too_long: "هر مرخصی حداکثر ۶۲ روز است؛ آن را در چند بخش ثبت کنید.",
  hours: "ساعت شروع و پایان غیبت را درست بنویسید.",
  reason: `توضیح حداکثر ${faNumber(REASON_MAX)} حرف است.`,
} as const;

function TimeOffTab({
  slug,
  data,
  month,
  onMonth,
}: {
  slug: string;
  data: Workspace;
  month: string;
  onMonth: (month: string) => void;
}) {
  const change = useChange(slug, data.specialist.id);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [allDay, setAllDay] = useState(true);
  const [hours, setHours] = useState<Window[]>([{ start: 600, end: 720 }]);
  const [reason, setReason] = useState("");
  const editable = data.can.timeOff;
  const inRange = (day: string) => range !== null && day >= range.from && day <= range.to;

  function pick(day: string) {
    if (!range || range.from !== range.to) {
      setRange({ from: day, to: day });
      return;
    }
    setRange(day < range.from ? { from: day, to: range.from } : { from: range.from, to: day });
  }

  function submit(windows: Window[]) {
    if (!range) {
      toast.error(OFF_ERROR.dates);
      return;
    }
    const w = allDay ? { start: 0, end: DAY_MINUTES } : windows[0];
    if (!w) {
      toast.error(OFF_ERROR.hours);
      return;
    }
    const entry = { from: range.from, to: range.to, start: w.start, end: w.end, reason };
    const bad = timeOffProblem(entry);
    if (bad) {
      toast.error(OFF_ERROR[bad]);
      return;
    }
    change.mutate(
      { kind: "addTimeOff", ...entry },
      {
        onSuccess: (r) => {
          if (r.ok) {
            setRange(null);
            setReason("");
          }
        },
      },
    );
  }

  return (
    <section className="mt-6" aria-label="مرخصی و عدم حضور">
      {editable && (
        <div className={card}>
          <h2 className="font-bold">ثبت مرخصی یا ساعت عدم حضور</h2>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">
            روز شروع و سپس روز پایان را در تقویم بزنید. برای یک روز، همان روز را یک بار بزنید.
            نوبت‌های ثبت‌شده لغو نمی‌شوند؛ فقط نوبت تازه در این زمان گرفته نمی‌شود.
          </p>
          <div className="mt-4">
            <MonthCalendar
              month={month}
              today={tehranToday()}
              selected={new Set(jalaliMonth(month).days.filter(inRange))}
              info={(day) => cellInfo(data, day)}
              onPick={pick}
              onMonth={(dir) => onMonth(otherMonth(month, dir))}
            />
          </div>
          <p className="mt-3 text-sm font-bold">
            {range
              ? range.from === range.to
                ? jalaliLong(range.from)
                : `از ${jalaliLong(range.from)} تا ${jalaliLong(range.to)}`
              : "روزی انتخاب نشده"}
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            تمام روز
          </label>
          <label className="mt-3 block text-xs text-muted-foreground">
            توضیح (اختیاری)
            <input
              value={reason}
              maxLength={REASON_MAX}
              onChange={(e) => setReason(e.target.value)}
              className={cn(input, "mt-1")}
            />
          </label>
          <div className="mt-3">
            {allDay ? (
              <button
                type="button"
                disabled={change.isPending}
                onClick={() => submit([])}
                className={primaryButton}
              >
                ثبت مرخصی
              </button>
            ) : (
              <WindowsEditor
                initial={hours}
                disabled={false}
                saving={change.isPending}
                allowEmpty={false}
                saveLabel="ثبت ساعت عدم حضور"
                onSave={(windows) => {
                  if (windows.length !== 1) {
                    toast.error("برای غیبت ساعتی فقط یک بازه بنویسید.");
                    return;
                  }
                  setHours(windows);
                  submit(windows);
                }}
              />
            )}
          </div>
        </div>
      )}

      <h2 className="mt-8 text-lg font-bold">مرخصی‌های پیش رو</h2>
      {data.upcomingOff.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">
          مرخصی ثبت نشده است.
        </p>
      ) : (
        <ul className="mt-3 divide-y rounded-2xl border bg-card px-5">
          {data.upcomingOff.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-bold">{jalaliLong(t.day)}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {t.start <= 0 && t.end >= DAY_MINUTES
                    ? "تمام روز"
                    : `${clock(t.start)} تا ${clock(t.end)}`}
                  {t.reason && ` · ${t.reason}`}
                </p>
              </div>
              {editable && (
                <button
                  type="button"
                  aria-label="حذف مرخصی"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ kind: "removeTimeOff", id: t.id })}
                  className="shrink-0 rounded-full p-2 text-muted-foreground hover:text-destructive disabled:opacity-40"
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
