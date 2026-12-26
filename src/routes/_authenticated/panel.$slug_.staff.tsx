import { useState } from "react";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { cleanName } from "@/lib/catalog-rules";
import { cleanMobile } from "@/lib/registration-rules";
import type { StaffChange, StaffResult } from "@/lib/staff-changes";
import { getStaff, updateStaff } from "@/lib/staff.functions";
import {
  cleanEmail,
  NO_PERMISSIONS,
  PERMISSIONS,
  type Permission,
  type Permissions,
} from "@/lib/staff-rules";
import { cn } from "@/lib/utils";

const staffQuery = (slug: string) =>
  queryOptions({ queryKey: ["panel", "staff", slug], queryFn: () => getStaff({ data: { slug } }) });

export const Route = createFileRoute("/_authenticated/panel/$slug_/staff")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(staffQuery(params.slug)),
  head: () => ({
    meta: [
      { title: "دسترسی متخصصان | SalonOS" },
      { name: "description", content: "دسترسی متخصصان و صندلی‌های سالن در SalonOS." },
      { property: "og:title", content: "دسترسی متخصصان | SalonOS" },
      { property: "og:description", content: "دسترسی متخصصان و صندلی‌های سالن در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffPage,
  errorComponent: StaffError,
  notFoundComponent: () => <NoAccess />,
});

type Staff = NonNullable<Awaited<ReturnType<typeof getStaff>>>;

const PERMISSION_LABEL: Record<Permission, { title: string; hint: string }> = {
  services: { title: "خدمات خودش", hint: "انتخاب خدمت، مدت، تمیزکاری، قیمت و صندلی" },
  define: { title: "تعریف خدمت و لاین تازه", hint: "افزودن خدمت، لاین یا صندلی به فهرست سالن" },
  schedule: { title: "ساعات کاری", hint: "برنامه هفتگی و ساعت روزهای خاص" },
  timeOff: { title: "مرخصی", hint: "ثبت و حذف مرخصی و ساعت عدم حضور" },
};

const RESULT_ERROR: Record<Exclude<StaffResult, { ok: true }>["reason"], string> = {
  forbidden: "اجازه این تغییر را ندارید",
  invalid: "مقدارها درست نیست.",
  taken: "این شخص یا متخصص قبلاً دعوت شده یا دسترسی دارد.",
  failed: "ذخیره نشد. دوباره تلاش کنید.",
  no_account: "با این شماره هنوز حسابی ساخته نشده است. اول خودش با همین شماره ثبت‌نام کند.",
};

const input = "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base";
const primaryButton =
  "shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40";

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
      <p className="text-sm leading-7 text-muted-foreground">این صفحه فقط برای مدیر سالن است.</p>
      <BackLink />
    </main>
  );
}

function StaffError({ reset }: ErrorComponentProps) {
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

function useStaffChange(slug: string) {
  const queryClient = useQueryClient();
  const save = useServerFn(updateStaff);
  return useMutation({
    mutationFn: (change: StaffChange) => save({ data: { slug, change } }),
    onSuccess: (result) => {
      if (result.ok) toast.success("ذخیره شد");
      else toast.error(RESULT_ERROR[result.reason]);
    },
    onError: () => toast.error(RESULT_ERROR.failed),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["panel", "staff", slug] }),
        queryClient.invalidateQueries({ queryKey: ["panel", "workspace", slug] }),
      ]),
  });
}

function PermissionSwitches({
  value,
  disabled,
  onChange,
}: {
  value: Permissions;
  disabled: boolean;
  onChange: (next: Permissions) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {PERMISSIONS.map((p) => (
        <label key={p} className="flex items-start justify-between gap-3 rounded-xl border p-3">
          <span className="min-w-0">
            <span className="block text-sm font-bold">{PERMISSION_LABEL[p].title}</span>
            <span className="block text-xs text-muted-foreground">{PERMISSION_LABEL[p].hint}</span>
          </span>
          <Switch
            dir="ltr"
            aria-label={PERMISSION_LABEL[p].title}
            checked={value[p]}
            disabled={disabled}
            onCheckedChange={(checked) => onChange({ ...value, [p]: checked })}
          />
        </label>
      ))}
    </div>
  );
}

function SpecialistCard({
  slug,
  specialist,
}: {
  slug: string;
  specialist: Staff["specialists"][number];
}) {
  const change = useStaffChange(slug);
  const [email, setEmail] = useState("");
  const [permissions, setPermissions] = useState<Permissions>({
    ...NO_PERMISSIONS,
    schedule: true,
    timeOff: true,
  });
  const login = specialist.login;

  return (
    <li className={cn("rounded-2xl border bg-card p-5", !specialist.active && "opacity-60")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{specialist.name}</p>
          <p className="text-sm text-muted-foreground">
            {specialist.title || "متخصص"}
            {!specialist.active && " · غیرفعال"}
          </p>
        </div>
        <Link
          to="/panel/$slug/specialist/$specialistId"
          params={{ slug, specialistId: specialist.id }}
          className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary"
        >
          <CalendarClock className="size-4" />
          خدمات و برنامه
        </Link>
      </div>

      {login ? (
        <div className="mt-4">
          <p className="text-sm">
            ورود با ایمیل{" "}
            <span dir="ltr" className="font-bold">
              {login.email}
            </span>
            {login.pending && (
              <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-xs">
                در انتظار پذیرش دعوت
              </span>
            )}
          </p>
          <div className="mt-3">
            <PermissionSwitches
              value={login.permissions}
              disabled={change.isPending}
              onChange={(next) =>
                change.mutate({ kind: "permissions", memberId: login.id, permissions: next })
              }
            />
          </div>
          <button
            type="button"
            disabled={change.isPending}
            onClick={() => change.mutate({ kind: "revoke", memberId: login.id })}
            className="mt-3 text-sm text-destructive disabled:opacity-40"
          >
            {login.pending ? "لغو دعوت" : "گرفتن دسترسی ورود"}
          </button>
        </div>
      ) : (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            // A mobile reaches an account that signs in with that number; an email, the older way.
            const phone = cleanMobile(email);
            const clean = phone ? null : cleanEmail(email);
            if (!phone && !clean) {
              toast.error("شماره موبایل یا ایمیل را درست بنویسید.");
              return;
            }
            change.mutate(
              phone
                ? { kind: "grantPhone", specialistId: specialist.id, phone, permissions }
                : { kind: "grant", specialistId: specialist.id, email: clean ?? "", permissions },
              { onSuccess: (r) => r.ok && setEmail("") },
            );
          }}
        >
          <p className="text-sm text-muted-foreground">
            شماره موبایلی را که متخصص با آن در SalonOS ثبت‌نام کرده (یا ایمیلش را) بنویسید تا خودش
            وارد پنل شود و فقط برنامه و خدمات خودش را ببیند.
          </p>
          <input
            aria-label="موبایل یا ایمیل متخصص"
            dir="ltr"
            type="text"
            inputMode="email"
            autoComplete="off"
            placeholder="09123456789"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={cn(input, "mt-3")}
          />
          <div className="mt-3">
            <PermissionSwitches value={permissions} disabled={false} onChange={setPermissions} />
          </div>
          <button type="submit" disabled={change.isPending} className={cn(primaryButton, "mt-3")}>
            دادن دسترسی
          </button>
        </form>
      )}
    </li>
  );
}

function StationRow({
  slug,
  station,
  lines,
}: {
  slug: string;
  station: Staff["stations"][number];
  lines: Staff["lines"];
}) {
  const change = useStaffChange(slug);
  const [name, setName] = useState(station.name);
  const [lineId, setLineId] = useState(station.lineId ?? "");
  const save = (active: boolean) => {
    const clean = cleanName(name);
    if (!clean) {
      toast.error("نام را بنویسید (حداکثر ۶۰ حرف).");
      return;
    }
    change.mutate({
      kind: "updateStation",
      id: station.id,
      name: clean,
      lineId: lineId || null,
      active,
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-2 py-3">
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
        {lines.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={change.isPending}
        onClick={() => save(station.active)}
        className={primaryButton}
      >
        ذخیره
      </button>
      <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
        {station.active ? "فعال" : "غیرفعال"}
        <Switch
          dir="ltr"
          aria-label="فعال"
          checked={station.active}
          disabled={change.isPending}
          onCheckedChange={save}
        />
      </label>
    </li>
  );
}

function AddStationForm({ slug, lines }: { slug: string; lines: Staff["lines"] }) {
  const change = useStaffChange(slug);
  const [name, setName] = useState("");
  const [lineId, setLineId] = useState("");
  return (
    <form
      className="flex flex-wrap gap-2 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const clean = cleanName(name);
        if (!clean) {
          toast.error("نام را بنویسید (حداکثر ۶۰ حرف).");
          return;
        }
        change.mutate(
          { kind: "addStation", name: clean, lineId: lineId || null },
          { onSuccess: (r) => r.ok && setName("") },
        );
      }}
    >
      <input
        aria-label="نام جایگاه تازه"
        placeholder="مثلاً صندلی ۳"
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
        {lines.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <button type="submit" disabled={change.isPending} className={primaryButton}>
        افزودن
      </button>
    </form>
  );
}

function StaffPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(staffQuery(slug));
  if (!data) return <NoAccess />;
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <BackLink />
      <h1 className="mt-4 text-2xl font-extrabold">متخصصان و دسترسی‌ها</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      <p className="mt-4 text-sm leading-7 text-muted-foreground">
        به هر متخصص با ایمیلش اجازه ورود بدهید و مشخص کنید چه چیزهایی را خودش تنظیم کند. متخصص فقط
        برنامه و خدمات خودش را می‌بیند و تغییر می‌دهد. متخصص تازه را از صفحه «خدمات و متخصصان» اضافه
        کنید.
      </p>
      <ul className="mt-6 grid gap-4">
        {data.specialists.map((sp) => (
          <SpecialistCard key={`${sp.id}-${sp.login?.id ?? "none"}`} slug={slug} specialist={sp} />
        ))}
      </ul>

      <h2 className="mt-10 text-lg font-bold">صندلی‌ها و جایگاه‌ها</h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">
        صندلی، تخت یا اتاقی که بعضی خدمات به آن نیاز دارند. هر متخصص در خدمات خودش جایگاه لازم را
        انتخاب می‌کند.
      </p>
      <div className="mt-3 rounded-2xl border bg-card px-5">
        <ul className="divide-y">
          {data.stations.map((s) => (
            <StationRow
              key={`${s.id}-${s.name}-${s.lineId ?? ""}-${String(s.active)}`}
              slug={slug}
              station={s}
              lines={data.lines}
            />
          ))}
        </ul>
        <AddStationForm slug={slug} lines={data.lines} />
      </div>
    </main>
  );
}
