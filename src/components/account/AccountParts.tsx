import { useState } from "react";
import {
  cleanMobile,
  cleanPersonName,
  STATUS_LABEL,
  type SalonStatus,
} from "@/lib/registration-rules";
import { cn } from "@/lib/utils";

export const inputClass = "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base";
export const primaryButton =
  "shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40";
export const outlineButton =
  "shrink-0 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary disabled:opacity-40";

export const RESULT_ERROR = {
  forbidden: "اجازه این کار را ندارید.",
  invalid: "مقدارها درست نیست یا این کار در وضعیت فعلی ممکن نیست.",
  review_required:
    "پیش از تأیید سالن، بررسی فیلدهای مشخص‌شده را ذخیره کنید و موارد ناقص را برطرف کنید.",
  taken: "این مورد قبلاً ثبت شده است.",
  failed: "ذخیره نشد. دوباره تلاش کنید.",
  profile: "برای رزرو، نام و شماره موبایل خود را در پروفایل وارد کنید.",
  locked: "این تنظیم برای این فیلد قابل تغییر نیست.",
  limit: "حداکثر ۶۰ فیلد فعال مجاز است؛ ابتدا فیلد دیگری را غیرفعال کنید.",
} as const;

const STATUS_TONE: Record<SalonStatus, string> = {
  draft: "bg-secondary text-foreground",
  pending_review: "bg-amber-100 text-amber-900",
  needs_completion: "bg-orange-100 text-orange-900",
  approved: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-900",
  suspended: "bg-zinc-200 text-zinc-800",
};

export function StatusBadge({ status }: { status: SalonStatus }) {
  return (
    <span className={cn("rounded-full px-3 py-1 text-xs font-bold", STATUS_TONE[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Name and own mobile: the minimum every account gives before it can book or run a salon. */
export function ProfileForm({
  initial,
  saving,
  onSave,
  submitLabel = "ذخیره",
  phoneLocked = false,
}: {
  initial: { fullName: string; phone: string | null };
  saving: boolean;
  onSave: (value: { fullName: string; phone: string }) => void;
  submitLabel?: string;
  /** The account signs in with this mobile: shown, not editable (the server keeps it anyway). */
  phoneLocked?: boolean;
}) {
  const [fullName, setFullName] = useState(initial.fullName);
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const name = cleanPersonName(fullName);
        const mobile = cleanMobile(phone);
        if (!name) {
          setProblem("نام و نام خانوادگی را کامل بنویسید.");
          return;
        }
        if (!mobile) {
          setProblem("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
          return;
        }
        setProblem(null);
        onSave({ fullName: name, phone: mobile });
      }}
    >
      <label className="grid gap-1 text-sm font-bold">
        نام و نام خانوادگی
        <input
          className={inputClass}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          autoComplete="name"
        />
      </label>
      <label className="grid gap-1 text-sm font-bold">
        شماره موبایل خودتان
        <input
          className={inputClass}
          dir="ltr"
          inputMode="tel"
          autoComplete="tel"
          placeholder="09xxxxxxxxx"
          value={phone}
          readOnly={phoneLocked}
          aria-readonly={phoneLocked}
          onChange={(e) => setPhone(e.target.value)}
        />
        {phoneLocked && (
          <span className="text-xs font-normal text-muted-foreground">
            شماره ورود شماست و از اینجا تغییر نمی‌کند.
          </span>
        )}
      </label>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <button type="submit" disabled={saving} className={cn(primaryButton, "justify-self-start")}>
        {saving ? "در حال ذخیره…" : submitLabel}
      </button>
    </form>
  );
}
