import { Link } from "@tanstack/react-router";
import { Check, ChevronLeft, CircleDashed, Lock, TriangleAlert } from "lucide-react";
import { faNumber } from "@/lib/format";
import type { SetupPlan, SetupStepStatus } from "@/lib/setup-status";

const LOOK: Record<SetupStepStatus, { label: string; box: string; dot: string }> = {
  done: { label: "کامل", box: "border-emerald-200 bg-emerald-50", dot: "bg-emerald-600" },
  incomplete: { label: "ناقص", box: "border-rose-200 bg-rose-50", dot: "bg-rose-500" },
  in_progress: { label: "در حال انجام", box: "border-amber-200 bg-amber-50", dot: "bg-amber-500" },
  blocked: { label: "مسدود", box: "border-stone-200 bg-stone-50", dot: "bg-stone-400" },
};

function StatusIcon({ status }: { status: SetupStepStatus }) {
  if (status === "done") return <Check className="size-3.5" strokeWidth={3} />;
  if (status === "blocked") return <Lock className="size-3.5" />;
  if (status === "in_progress") return <CircleDashed className="size-3.5" />;
  return <TriangleAlert className="size-3.5" />;
}

export default function SetupDashboard({ plan, slug }: { plan: SetupPlan; slug: string }) {
  const remaining = plan.totalRequired - plan.doneRequired;

  return (
    <section className="mt-8 overflow-hidden rounded-3xl border bg-card shadow-sm">
      <div className="grid gap-5 border-b px-5 py-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <div className="flex items-baseline gap-1">
          <span className="text-3xl font-extrabold tabular-nums">{faNumber(plan.percent)}</span>
          <span className="text-sm font-bold text-muted-foreground">درصد</span>
        </div>
        <div className="min-w-0">
          <p className="font-bold">
            {plan.percent === 100 ? "سالن آماده پذیرش رزرو است" : "راه‌اندازی سالن کامل نشده"}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {plan.doneRequired} از {faNumber(plan.totalRequired)} مرحله لازم کامل شده
            {remaining > 0 ? "؛ " + faNumber(remaining) + " مرحله مانده" : ""}
            {plan.blockedRequired > 0
              ? " و " + faNumber(plan.blockedRequired) + " مرحله به دلیل مرحله‌های قبلی مسدود است"
              : ""}
            .
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-600 transition-[width] duration-500"
              style={{ width: plan.percent + "%" }}
            />
          </div>
        </div>
      </div>

      <ol className="divide-y">
        {plan.steps.map((step, index) => {
          const look = LOOK[step.status];
          return (
            <li key={step.key} className="px-5 py-4">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                <span
                  className={
                    "mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold " +
                    look.box
                  }
                >
                  <StatusIcon status={step.status} />
                  {look.label}
                </span>

                <div className="min-w-0">
                  <p className="font-bold">
                    <span className="text-muted-foreground">{faNumber(index + 1)}. </span>
                    {step.title}
                    {!step.required && (
                      <span className="mr-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                        اختیاری
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.hint}</p>
                  {step.reason && (
                    <p className="mt-1 text-sm font-bold text-rose-700">{step.reason}</p>
                  )}
                </div>

                <Link
                  to={step.to}
                  params={{ slug }}
                  className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded-full border px-3 py-1 text-xs font-bold"
                >
                  {step.status === "done" ? "ویرایش" : "تکمیل"}
                  <ChevronLeft className="size-3.5" />
                </Link>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
