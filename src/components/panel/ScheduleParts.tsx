import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { clock, faNumber } from "@/lib/format";
import {
  checkWindows,
  jalaliMonth,
  jalaliOf,
  parseClock,
  type Window,
  type WindowProblem,
} from "@/lib/schedule-rules";
import { cn } from "@/lib/utils";

/** Persian week: Saturday first. JavaScript weekday numbers (0 = Sunday). */
export const WEEK: { weekday: number; name: string; short: string }[] = [
  { weekday: 6, name: "شنبه", short: "ش" },
  { weekday: 0, name: "یکشنبه", short: "ی" },
  { weekday: 1, name: "دوشنبه", short: "د" },
  { weekday: 2, name: "سه‌شنبه", short: "س" },
  { weekday: 3, name: "چهارشنبه", short: "چ" },
  { weekday: 4, name: "پنجشنبه", short: "پ" },
  { weekday: 5, name: "جمعه", short: "ج" },
];

export const WINDOW_ERROR: Record<WindowProblem | "clock", string> = {
  clock: "ساعت را مثل ۹ یا ۹:۳۰ بنویسید.",
  range: "ساعت باید بین ۰:۰۰ تا ۲۴:۰۰ باشد.",
  order: "ساعت پایان باید بعد از شروع باشد.",
  grid: "دقیقه‌ها باید مضرب ۵ باشند.",
  overlap: "بازه‌ها روی هم افتاده‌اند.",
};

export const windowsText = (windows: Window[]) =>
  windows.map((w) => `${clock(w.start)}–${clock(w.end)}`).join("، ");

type Row = { start: string; end: string };
const toRows = (windows: Window[]): Row[] =>
  windows.map((w) => ({ start: clock(w.start), end: clock(w.end) }));

/**
 * Editor for the working windows of one day (e.g. 9:00–13:00 and 15:00–20:00).
 * Calls onSave with checked, sorted windows; an empty list means "no work that day".
 */
export function WindowsEditor({
  initial,
  disabled,
  saving,
  saveLabel = "ذخیره",
  allowEmpty = true,
  onSave,
}: {
  initial: Window[];
  disabled: boolean;
  saving: boolean;
  saveLabel?: string;
  allowEmpty?: boolean;
  onSave: (windows: Window[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>(toRows(initial));
  const [problem, setProblem] = useState<string | null>(null);
  const field =
    "w-20 rounded-xl border bg-background px-2 py-1.5 text-center text-base tabular-nums";

  function submit() {
    const parsed: Window[] = [];
    for (const row of rows) {
      const start = parseClock(row.start);
      const end = parseClock(row.end);
      if (start === null || end === null) {
        setProblem(WINDOW_ERROR.clock);
        return;
      }
      parsed.push({ start, end });
    }
    if (parsed.length === 0 && !allowEmpty) {
      setProblem("دست‌کم یک بازه ساعت بنویسید.");
      return;
    }
    const checked = checkWindows(parsed);
    if (!checked.ok) {
      setProblem(WINDOW_ERROR[checked.problem]);
      return;
    }
    setProblem(null);
    onSave(checked.windows);
  }

  return (
    <div>
      <div className="flex flex-col gap-2">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">بدون ساعت کاری</p>}
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              aria-label="ساعت شروع"
              dir="ltr"
              inputMode="numeric"
              placeholder="9:00"
              disabled={disabled}
              value={row.start}
              onChange={(e) =>
                setRows((prev) =>
                  prev.map((r, j) => (j === i ? { ...r, start: e.target.value } : r)),
                )
              }
              className={field}
            />
            <span className="text-muted-foreground">تا</span>
            <input
              aria-label="ساعت پایان"
              dir="ltr"
              inputMode="numeric"
              placeholder="18:00"
              disabled={disabled}
              value={row.end}
              onChange={(e) =>
                setRows((prev) => prev.map((r, j) => (j === i ? { ...r, end: e.target.value } : r)))
              }
              className={field}
            />
            {!disabled && (
              <button
                type="button"
                aria-label="حذف بازه"
                onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                className="rounded-full p-1.5 text-muted-foreground hover:text-destructive"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        ))}
      </div>
      {!disabled && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {rows.length < 6 && (
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, { start: "", end: "" }])}
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm"
            >
              <Plus className="size-4" />
              بازه
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={submit}
            className="rounded-full bg-primary px-4 py-1.5 text-sm font-bold text-primary-foreground disabled:opacity-40"
          >
            {saveLabel}
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

const monthTitle = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export type CellInfo = { tone: "work" | "date" | "off" | "closed"; text: string };

/**
 * A Jalali month as a 7-column grid (Saturday first). `info` describes each date;
 * tapping a date calls onPick. Selected dates are highlighted.
 */
export function MonthCalendar({
  month,
  today,
  selected,
  info,
  onPick,
  onMonth,
}: {
  month: string;
  today: string;
  selected: Set<string>;
  info: (day: string) => CellInfo;
  onPick: (day: string) => void;
  onMonth: (direction: -1 | 1) => void;
}) {
  const grid = jalaliMonth(month);
  return (
    <div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="ماه قبل"
          onClick={() => onMonth(-1)}
          className="rounded-full border p-2"
        >
          <ChevronRight className="size-4" />
        </button>
        <p className="font-bold">{monthTitle.format(new Date(`${grid.first}T00:00:00Z`))}</p>
        <button
          type="button"
          aria-label="ماه بعد"
          onClick={() => onMonth(1)}
          className="rounded-full border p-2"
        >
          <ChevronLeft className="size-4" />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {WEEK.map((d) => (
          <span key={d.weekday}>{d.short}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: grid.lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {grid.days.map((day) => {
          const cell = info(day);
          const isSelected = selected.has(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${faNumber(jalaliOf(day).day)}: ${cell.text}`}
              onClick={() => onPick(day)}
              className={cn(
                "flex min-h-16 flex-col items-center justify-start gap-0.5 rounded-xl border p-1 text-xs",
                cell.tone === "work" && "bg-card",
                cell.tone === "date" && "border-primary/50 bg-primary/10",
                cell.tone === "off" && "bg-destructive/10",
                cell.tone === "closed" && "bg-muted text-muted-foreground",
                isSelected && "ring-2 ring-primary",
                day === today && "font-extrabold",
              )}
            >
              <span className="text-sm">{faNumber(jalaliOf(day).day)}</span>
              <span className="line-clamp-2 leading-4">{cell.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
