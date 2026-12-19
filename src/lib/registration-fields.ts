/**
 * Registration field rules shared by the admin field screen, the owner's form and the server (0012).
 * Pure. The database repeats every rule (migration 0012: registration_value_problem,
 * clean_registration_value, registration_field_locks, the 60-field limit and require_admin_reason), so
 * these give early, Persian errors; they never decide on their own.
 */
import { faNumber, normalizePhone } from "./format";
import {
  SALON_STATUSES,
  STATUS_LABEL,
  type FieldRule,
  type SalonStatus,
} from "./registration-rules";

export type FieldKind = FieldRule["kind"];
export type FieldStage = FieldRule["stage"];
export type FieldSource = FieldRule["source"];

export const FIELD_KINDS = [
  "text",
  "long_text",
  "phone",
  "email",
  "file",
  "image",
  "images",
  "hours",
] as const satisfies readonly FieldKind[];
export const FIELD_STAGES = [
  "signup",
  "profile",
  "documents",
] as const satisfies readonly FieldStage[];

export const KIND_LABEL: Record<FieldKind, string> = {
  text: "متن کوتاه",
  long_text: "متن بلند",
  phone: "شماره تلفن",
  email: "ایمیل",
  file: "فایل (یک عدد)",
  image: "تصویر (یک عدد)",
  images: "چند تصویر (تا ۱۰ عدد)",
  hours: "ساعات کاری",
};
export const SOURCE_LABEL: Record<FieldSource, string> = {
  salon: "اطلاعات اصلی سالن",
  owner: "پروفایل مالک",
  value: "فیلد تکمیلی",
};

export const MAX_ACTIVE_FIELDS = 60;
export const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;
export const PHONE_PATTERN = /^\+?[0-9]{5,20}$/;
// Same as the database (0012); explicit ASCII classes so JavaScript and PostgreSQL agree.
export const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

export const isFileKind = (kind: FieldKind) =>
  kind === "file" || kind === "image" || kind === "images";

/** Length in characters (code points), as PostgreSQL's char_length counts. */
export const charLength = (s: string) => [...s].length;

/**
 * Leading and trailing whitespace removed: JavaScript's \s set, which public.trim_ws repeats
 * character by character.
 */
export const trimWs = (s: string) => s.replace(/^\s+|\s+$/g, "");

/** The value as it is checked and stored (public.clean_registration_value). */
export function cleanFieldValue(kind: FieldKind, value: string): string {
  if (kind === "phone") return normalizePhone(value);
  if (kind === "email") return trimWs(value);
  return value;
}

export type ValueProblem =
  | "files_not_allowed"
  | "too_long"
  | "bad_phone"
  | "bad_email"
  | "value_not_allowed"
  | "too_many_files";

export const PROBLEM_LABEL: Record<ValueProblem, string> = {
  files_not_allowed: "برای این مورد فایل لازم نیست.",
  too_long: "متن بیش از حد مجاز است.",
  bad_phone: "شماره تلفن درست نیست؛ ۵ تا ۲۰ رقم، با + در ابتدا در صورت نیاز.",
  bad_email: "ایمیل درست نیست.",
  value_not_allowed: "برای این مورد فقط فایل پذیرفته می‌شود.",
  too_many_files: "تعداد فایل‌ها بیش از حد مجاز است.",
};

const MAX_TEXT: Partial<Record<FieldKind, number>> = { text: 200, long_text: 2000, hours: 300 };

/**
 * Why an already cleaned value does not fit its kind, or null (public.registration_value_problem).
 * Empty is always fine: whether a field is required is checked at submit and approval.
 */
export function valueProblem(kind: FieldKind, value: string, files: string[]): ValueProblem | null {
  if (isFileKind(kind)) {
    if (value !== "") return "value_not_allowed";
    if (files.length > (kind === "images" ? 10 : 1)) return "too_many_files";
    return null;
  }
  if (files.length > 0) return "files_not_allowed";
  if (value === "") return null;
  const max = MAX_TEXT[kind];
  if (max !== undefined) return charLength(value) > max ? "too_long" : null;
  if (kind === "phone") return PHONE_PATTERN.test(value) ? null : "bad_phone";
  if (kind === "email")
    return charLength(value) <= 120 && EMAIL_PATTERN.test(value) ? null : "bad_email";
  return null;
}

/** Field settings a field may change (in the admin form and admin_update_registration_field). */
export const FIELD_SETTINGS = [
  "label",
  "stage",
  "required_to_submit",
  "required_to_activate",
  "needs_admin_review",
  "is_private",
  "is_active",
] as const;
export type FieldSetting = (typeof FIELD_SETTINGS)[number];

/** Settings that can never change for this field (public.registration_field_locks). */
export function lockedSettings(field: { key: string; kind: FieldKind; source: FieldSource }) {
  const locked: FieldSetting[] = [];
  if (field.key === "name") locked.push("is_active", "required_to_submit");
  if (field.source === "owner" || field.source === "salon" || isFileKind(field.kind))
    locked.push("is_private");
  return locked;
}

export type FieldSettings = {
  label: string;
  stage: FieldStage;
  required_to_submit: boolean;
  required_to_activate: boolean;
  needs_admin_review: boolean;
  is_private: boolean;
  is_active: boolean;
};
export type FieldChanges = Partial<FieldSettings>;

/** Only the settings that really changed; the label is compared trimmed. */
export function changedSettings(before: FieldSettings, edited: FieldSettings): FieldChanges {
  const out: Record<string, string | boolean> = {};
  for (const k of FIELD_SETTINGS) {
    const next = k === "label" ? trimWs(edited.label) : edited[k];
    const prev = k === "label" ? trimWs(before.label) : before[k];
    if (next !== prev) out[k] = next;
  }
  return out as FieldChanges;
}

/** Every key exactly once: what admin_reorder_registration_fields accepts. */
export function isPermutation(keys: readonly string[], all: readonly string[]) {
  if (keys.length !== all.length) return false;
  const set = new Set(keys);
  return set.size === keys.length && all.every((k) => set.has(k));
}

/** A reason for an admin change: 3..500 characters after trimming (public.require_admin_reason). */
export const reasonOk = (reason: string) => {
  const n = charLength(trimWs(reason));
  return n >= 3 && n <= 500;
};

export const labelOk = (label: string) => {
  const n = charLength(trimWs(label));
  return n >= 2 && n <= 80;
};

/** Whether one more field may be active (switching an inactive one on, or creating one). */
export const canActivateAnother = (activeCount: number) => activeCount < MAX_ACTIVE_FIELDS;

/**
 * What a requirement change means for existing salons, from the "missing" counts per status. Changing
 * the field rules never changes a salon's status; it counts at the next submit or approval only.
 */
export function requirementImpact(
  before: Pick<FieldSettings, "required_to_submit" | "required_to_activate" | "is_active">,
  after: Pick<FieldSettings, "required_to_submit" | "required_to_activate" | "is_active">,
  missing: Partial<Record<SalonStatus, number>>,
): string[] {
  const n = (s: SalonStatus) => missing[s] ?? 0;
  const lines: string[] = [];
  const nowSubmit = after.is_active && after.required_to_submit;
  const nowActivate = after.is_active && (after.required_to_submit || after.required_to_activate);
  const wasSubmit = before.is_active && before.required_to_submit;
  const wasActivate =
    before.is_active && (before.required_to_submit || before.required_to_activate);
  const editable = n("draft") + n("needs_completion") + n("rejected");
  if (nowSubmit && !wasSubmit && editable > 0)
    lines.push(
      `${faNumber(editable)} درخواست پیش‌نویس، نیازمند تکمیل یا ردشده برای ارسال باید این مورد را پر کنند.`,
    );
  if (nowActivate && !wasActivate && n("pending_review") > 0)
    lines.push(
      `${faNumber(n("pending_review"))} درخواست در انتظار بررسی تا تکمیل این مورد قابل تأیید نیستند.`,
    );
  if ((nowActivate && !wasActivate) || (nowSubmit && !wasSubmit)) {
    const live = n("approved") + n("suspended");
    if (live > 0)
      lines.push(
        `${faNumber(live)} سالن تأییدشده یا تعلیق‌شده این مورد را ندارند؛ وضعیت آن‌ها تغییر نمی‌کند.`,
      );
  }
  return lines;
}

/** "3 در انتظار بررسی، 1 تأییدشده" from the missing counts per status. */
export function missingSummary(missing: Partial<Record<SalonStatus, number>>) {
  return SALON_STATUSES.filter((s) => (missing[s] ?? 0) > 0)
    .map((s) => `${faNumber(missing[s] ?? 0)} ${STATUS_LABEL[s]}`)
    .join("، ");
}
