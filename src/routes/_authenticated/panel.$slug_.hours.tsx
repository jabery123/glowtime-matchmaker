import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MonthCalendar, WEEK, WindowsEditor, windowsText } from "@/components/panel/ScheduleParts";
import { Switch } from "@/components/ui/switch";
import { clock, jalaliLong, tehranToday } from "@/lib/format";
import { getSalonSchedule, updateSalonSchedule } from "@/lib/salon-schedule.functions";
import type { SalonSchedule, SalonScheduleChange } from "@/lib/salon-schedule.server";
import {
  DAY_MINUTES,
  jalaliMonth,
  otherMonth,
  REASON_MAX,
  type Window,
} from "@/lib/schedule-rules";
import { cn } from "@/lib/utils";

const scheduleQuery = (slug: string) =>
  queryOptions({
    queryKey: ["panel", "salon-hours", slug],
    queryFn: () => getSalonSchedule({ data: { slug, today: tehranToday() } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/hours")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(scheduleQuery(params.slug)),
  head: () => ({
    meta: [
      { title: "ساعات کاری و تعطیلات سالن | SalonOS" },
      { name: "description", content: "ساعات کاری هفتگی و تعطیلات سالن در SalonOS." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SalonHoursPage,
});

const RESULT_ERROR = {
  forbidden: "اجازه این تغییر را ندارید.",
  invalid: "مقدارها درست نیست. بازه‌ها را بررسی کنید.",
  missing: "این بخش هنوز روی پایگاه داده فعال نشده است.",
  failed: "ذخیره نشد. دوباره تلاش کنید.",
} as const;
const CLOSURE_ERROR = {
  dates: "روز شروع و پایان را در تقویم انتخاب کنید.",
  hours: "ساعت شروع و پایان تعطیلی درست نیست.",
};

const card = "rounded-2xl border bg-card p-5";
const input = "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base";
const primaryButton =
  "shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40";

function SalonHoursPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(scheduleQuery(slug));
  const queryClient = useQueryClient();
  const update = useServerFn(updateSalonSchedule);
  const change = useMutation({
    mutationFn: (c: SalonScheduleChange) => update({ data: { slug, change: c } }),
    onSuccess: async (r) => {
      if (r.ok) toast.success("ذخیره شد");
      else toast.error(RESULT_ERROR[r.reason]);
      await queryClient.invalidateQueries({ queryKey: ["panel", "salon-hours", slug] });
    },
    onError: () => toast.error(RESULT_ERROR.failed),
  });

  if (!data) {
    return (
      <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
        <p className="rounded-2xl bg-secondary p-5">فقط مدیر سالن به این صفحه دسترسی دارد.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <Link
        to="/panel/$slug"
        params={{ slug }}
        className="inline-flex items-center gap-1 text-sm font-bold text-primary"
      >
        <ChevronRight className="size-4" />
        تنظیمات سالن
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold">ساعات کاری و تعطیلات سالن</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>
      {!data.ready ? (
        <p className="mt-6 rounded-2xl bg-secondary p-5 text-sm leading-7">
          {RESULT_ERROR.missing}
        </p>
      ) : (
        <>
          <WeeklyHours data={data} saving={change.isPending} onChange={change.mutate} />
          <Closures data={data} saving={change.isPending} onChange={change.mutate} />
        </>
      )}
    </main>
  );
}

function WeeklyHours({
  data,
  saving,
  onChange,
}: {
  data: SalonSchedule;
  saving: boolean;
  onChange: (c: SalonScheduleChange) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <section className={cn(card, "mt-8")} aria-labelledby="weekly-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="weekly-heading" className="font-bold">
            ساعات کاری هفتگی سالن
          </h2>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">
            روشن: نوبت فقط در این ساعت‌ها گرفته می‌شود و ساعات متخصصان باید داخل آن باشد. روزی که
            بازه ندارد تعطیل است. خاموش: هر متخصص با ساعات خودش کار می‌کند. نوبت‌های ثبت‌شده تغییر
            نمی‌کنند.
          </p>
        </div>
        <Switch
          aria-label="فعال بودن ساعات کاری سالن"
          checked={data.enabled}
          disabled={saving}
          onCheckedChange={(enabled) => onChange({ kind: "enable", enabled })}
        />
      </div>
      <ul className="mt-4 divide-y">
        {WEEK.map((d) => {
          const windows: Window[] = data.hours
            .filter((h) => h.weekday === d.weekday)
            .map((h) => ({ start: h.start, end: h.end }));
          return (
            <li key={d.weekday} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold">{d.name}</span>
                <span className="text-sm text-muted-foreground">
                  {windows.length ? windowsText(windows) : "تعطیل"}
                </span>
                <button
                  type="button"
                  className="text-sm font-bold text-primary"
                  onClick={() => setEditing(editing === d.weekday ? null : d.weekday)}
                >
                  {editing === d.weekday ? "بستن" : "ویرایش"}
                </button>
              </div>
              {editing === d.weekday && (
                <div className="mt-3">
                  <WindowsEditor
                    initial={windows}
                    disabled={false}
                    saving={saving}
                    onSave={(w) => onChange({ kind: "setWeekday", weekday: d.weekday, windows: w })}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Closures({
  data,
  saving,
  onChange,
}: {
  data: SalonSchedule;
  saving: boolean;
  onChange: (c: SalonScheduleChange) => void;
}) {
  const [month, setMonth] = useState(tehranToday());
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [allDay, setAllDay] = useState(true);
  const [reason, setReason] = useState("");
  const inRange = (day: string) => range !== null && day >= range.from && day <= range.to;
  const closedOn = (day: string) => data.closures.some((c) => day >= c.from && day <= c.to);

  function pick(day: string) {
    if (!range || range.from !== range.to) {
      setRange({ from: day, to: day });
      return;
    }
    setRange(day < range.from ? { from: day, to: range.from } : { from: range.from, to: day });
  }

  function add(w: Window | undefined) {
    if (!range) {
      toast.error(CLOSURE_ERROR.dates);
      return;
    }
    if (!w) {
      toast.error(CLOSURE_ERROR.hours);
      return;
    }
    onChange({ kind: "addClosure", ...range, start: w.start, end: w.end, reason });
    setRange(null);
    setReason("");
  }

  return (
    <section className={cn(card, "mt-8")} aria-labelledby="closures-heading">
      <h2 id="closures-heading" className="font-bold">
        تعطیلات و بسته بودن سالن
      </h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">
        روز شروع و سپس روز پایان را بزنید. در این زمان برای هیچ متخصصی نوبت گرفته نمی‌شود. نوبت‌های
        ثبت‌شده لغو نمی‌شوند. این تعطیلی حتی وقتی ساعات هفتگی خاموش است اعمال می‌شود.
      </p>
      <div className="mt-4">
        <MonthCalendar
          month={month}
          today={tehranToday()}
          selected={new Set(jalaliMonth(month).days.filter(inRange))}
          info={(day) =>
            closedOn(day) ? { tone: "off", text: "تعطیل" } : { tone: "work", text: "" }
          }
          onPick={pick}
          onMonth={(dir) => setMonth(otherMonth(month, dir))}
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
        توضیح داخلی (به مشتری نشان داده نمی‌شود)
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
            disabled={saving}
            onClick={() => add({ start: 0, end: DAY_MINUTES })}
            className={primaryButton}
          >
            ثبت تعطیلی
          </button>
        ) : (
          <WindowsEditor
            initial={[{ start: 600, end: 720 }]}
            disabled={false}
            saving={saving}
            allowEmpty={false}
            saveLabel="ثبت ساعت تعطیلی"
            onSave={(w) => {
              if (w.length !== 1) {
                toast.error("برای تعطیلی ساعتی فقط یک بازه بنویسید.");
                return;
              }
              add(w[0]);
            }}
          />
        )}
      </div>
      <ul className="mt-6 grid gap-2">
        {data.closures.length === 0 && (
          <li className="text-sm text-muted-foreground">تعطیلی پیش رو ثبت نشده است.</li>
        )}
        {data.closures.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm"
          >
            <span className="min-w-0">
              <span className="block font-bold">
                {c.from === c.to
                  ? jalaliLong(c.from)
                  : `از ${jalaliLong(c.from)} تا ${jalaliLong(c.to)}`}
              </span>
              <span className="text-muted-foreground">
                {c.start === 0 && c.end === DAY_MINUTES
                  ? "تمام روز"
                  : `ساعت ${clock(c.start)} تا ${clock(c.end)}`}
                {c.reason && ` · ${c.reason}`}
              </span>
            </span>
            <button
              type="button"
              aria-label="حذف تعطیلی"
              disabled={saving}
              onClick={() => onChange({ kind: "removeClosure", id: c.id })}
              className="rounded-full p-2 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
