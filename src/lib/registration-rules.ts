/**
 * Registration, membership and salon approval rules. Pure; the database (migration 0007) repeats every
 * check in its functions and row-level security, so these only shape the screens and early errors.
 */
import { normalizePhone } from "./format";

export const SALON_STATUSES = [
  "draft",
  "pending_review",
  "needs_completion",
  "approved",
  "rejected",
  "suspended",
] as const;
export type SalonStatus = (typeof SALON_STATUSES)[number];

export const STATUS_LABEL: Record<SalonStatus, string> = {
  draft: "پیش‌نویس",
  pending_review: "در انتظار بررسی",
  needs_completion: "نیازمند تکمیل",
  approved: "تأییدشده",
  rejected: "ردشده",
  suspended: "تعلیق‌شده",
};

export const asStatus = (raw: unknown): SalonStatus =>
  SALON_STATUSES.includes(raw as SalonStatus) ? (raw as SalonStatus) : "approved";

/** The owner may edit and (re)submit the request only in these states. */
export const ownerCanEdit = (status: SalonStatus) =>
  status === "draft" || status === "needs_completion" || status === "rejected";

export const REVIEW_ACTIONS = [
  "approve",
  "reject",
  "request_completion",
  "suspend",
  "reinstate",
] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export const ACTION_LABEL: Record<ReviewAction, string> = {
  approve: "تأیید",
  reject: "رد درخواست",
  request_completion: "درخواست تکمیل اطلاعات",
  suspend: "تعلیق",
  reinstate: "فعال‌سازی دوباره",
};

const NEXT: Record<ReviewAction, Partial<Record<SalonStatus, SalonStatus>>> = {
  approve: { pending_review: "approved" },
  reject: { pending_review: "rejected", needs_completion: "rejected" },
  request_completion: { pending_review: "needs_completion" },
  suspend: { approved: "suspended" },
  reinstate: { suspended: "approved" },
};

/** Status after an admin action, or null when the action is not possible from this status. */
export const nextStatus = (status: SalonStatus, action: ReviewAction): SalonStatus | null =>
  NEXT[action][status] ?? null;

export const actionsFor = (status: SalonStatus): ReviewAction[] =>
  REVIEW_ACTIONS.filter((a) => nextStatus(status, a) !== null);

/** Reject, ask for completion and suspend must say why. */
export const needsReason = (action: ReviewAction) =>
  action === "reject" || action === "request_completion" || action === "suspend";

/** An Iranian mobile number as stored (09xxxxxxxxx), or null. Accepts Persian digits and +98. */
export function cleanMobile(raw: string): string | null {
  const phone = normalizePhone(raw.trim());
  return /^09\d{9}$/.test(phone) ? phone : null;
}

/** A person's name as stored, or null when it is too short or long. */
export function cleanPersonName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, " ");
  return name.length >= 2 && name.length <= 80 ? name : null;
}

export type Profile = { fullName: string; phone: string | null; phoneVerified: boolean };

/**
 * What a signed-in person still has to give before booking: their own name and mobile.
 * A verified mobile is required only when the platform switch says so (until the SMS provider is
 * connected it is off).
 */
export function bookingProfileGaps(
  profile: Profile | null,
  requireVerifiedPhone: boolean,
): ("name" | "phone" | "verify")[] {
  const gaps: ("name" | "phone" | "verify")[] = [];
  if (!profile || cleanPersonName(profile.fullName) === null) gaps.push("name");
  if (!profile?.phone) gaps.push("phone");
  else if (requireVerifiedPhone && !profile.phoneVerified) gaps.push("verify");
  return gaps;
}

export type FieldRule = {
  key: string;
  label: string;
  kind: "text" | "long_text" | "phone" | "email" | "file" | "image" | "images" | "hours";
  source: "salon" | "owner" | "value";
  stage: "signup" | "profile" | "documents";
  requiredToSubmit: boolean;
  requiredToActivate: boolean;
  needsAdminReview: boolean;
  isPrivate: boolean;
};

export const STAGE_LABEL: Record<FieldRule["stage"], string> = {
  signup: "اطلاعات پایه",
  profile: "معرفی سالن",
  documents: "مدارک",
};

/** Salon columns the owner edits through save_salon_registration. */
export const SALON_COLUMNS = [
  "name",
  "city",
  "address",
  "phone",
  "email",
  "description",
  "tagline",
] as const;
export type SalonColumn = (typeof SALON_COLUMNS)[number];
export const isSalonColumn = (key: string): key is SalonColumn =>
  (SALON_COLUMNS as readonly string[]).includes(key);

export const isFileKind = (kind: FieldRule["kind"]) =>
  kind === "file" || kind === "image" || kind === "images";

/** Storage path for an uploaded registration file: always inside the salon's own folder. */
export function filePath(salonId: string, fieldKey: string, fileName: string, now = Date.now()) {
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(fileName)?.[1] ?? "bin").toLowerCase();
  return `${salonId}/${fieldKey}-${now}.${ext}`;
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const ROLE_LABEL = {
  owner: "مالک",
  manager: "مدیر",
  receptionist: "منشی",
  specialist: "متخصص",
} as const;
export type MemberRole = keyof typeof ROLE_LABEL;
