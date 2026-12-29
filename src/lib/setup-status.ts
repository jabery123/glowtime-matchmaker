import { faNumber } from "./format";

/**
 * The setup map of one salon, computed from rows that already exist.
 * Pure: no I/O, no Supabase client. Every number here comes from the database.
 */

export type SetupStepStatus = "done" | "incomplete" | "in_progress" | "blocked";

export type SetupRoute =
  | "/panel/$slug"
  | "/panel/$slug/hours"
  | "/panel/$slug/catalog"
  | "/panel/$slug/prices"
  | "/panel/$slug/staff"
  | "/panel/$slug/members";

export type SetupSnapshot = {
  name: string;
  city: string;
  address: string;
  salonStatus: string | null;
  salonActive: boolean;
  slotStepMin: number;
  cancelMinBefore: number | null;
  operatingHoursEnabled: boolean;
  salonHourDays: number;
  activeLines: number;
  activeServices: number;
  servicesWithoutLine: number;
  servicesWithoutSpecialist: number;
  activeSpecialists: number;
  offers: number;
  offersWithoutPrice: number;
  offersWithoutDuration: number;
  specialistsWithoutOffer: number;
  specialistsWithoutHours: number;
  workHourWeekdays: number;
  dayOverrides: number;
  timeOffCount: number;
  stations: number;
  memberCount: number;
  pendingInvites: number;
};

export type SetupStep = {
  key: string;
  title: string;
  hint: string;
  required: boolean;
  status: SetupStepStatus;
  reason: string | null;
  dependsOn: string[];
  to: SetupRoute;
};

export type SetupPlan = {
  percent: number;
  doneRequired: number;
  totalRequired: number;
  blockedRequired: number;
  setupComplete: boolean;
  approvedAndActive: boolean;
  steps: SetupStep[];
};

const filled = (value: string) => value.trim().length > 0;

function step(
  key: string,
  title: string,
  hint: string,
  to: SetupRoute,
  required: boolean,
  done: boolean,
  partial: boolean,
  blockedBy: string | null,
  reason: string | null,
  dependsOn: string[] = [],
): SetupStep {
  const status: SetupStepStatus = blockedBy
    ? "blocked"
    : done
      ? "done"
      : partial
        ? "in_progress"
        : "incomplete";
  return {
    key,
    title,
    hint,
    to,
    required,
    status,
    reason: blockedBy ? "اول مرحله «" + blockedBy + "» را کامل کنید" : done ? null : reason,
    dependsOn,
  };
}

function reviewReason(status: string | null, active: boolean): string {
  if (status === "rejected") return "درخواست سالن رد شده است؛ وضعیت را در پنل پیگیری کنید";
  if (status === "needs_completion") return "مدیر مرکزی تکمیل اطلاعات بیشتری درخواست کرده است";
  if (status === "suspended") return "فعالیت سالن توسط مدیر مرکزی تعلیق شده است";
  if (status === "pending_review") {
    return "تنظیمات کامل است؛ درخواست در انتظار بررسی مدیر مرکزی است";
  }
  if (status === "approved" && !active) return "سالن تأیید شده اما هنوز فعال نشده است";
  return "تنظیمات کامل است؛ سالن هنوز تأیید و فعال نشده است";
}

export function computeSetup(snapshot: SetupSnapshot): SetupPlan {
  const s = snapshot;

  // Address and imagery are optional at this stage; name and city are the required identity.
  const baseDone = filled(s.name) && filled(s.city);
  const linesDone = s.activeLines > 0;
  const servicesDone = s.activeServices > 0 && s.servicesWithoutLine === 0;
  const specialistsDone = s.activeSpecialists > 0;
  const offersDone =
    s.offers > 0 && s.specialistsWithoutOffer === 0 && s.servicesWithoutSpecialist === 0;
  const pricesDone = s.offers > 0 && s.offersWithoutPrice === 0 && s.offersWithoutDuration === 0;
  const hoursDone = specialistsDone && s.specialistsWithoutHours === 0 && s.workHourWeekdays > 0;
  const membersDone = s.memberCount > 0;
  const rulesDone = s.slotStepMin > 0 && s.cancelMinBefore !== null && s.cancelMinBefore >= 0;
  const salonHoursDone = !s.operatingHoursEnabled || s.salonHourDays > 0;
  const approvedAndActive = s.salonStatus === "approved" && s.salonActive;

  const steps: SetupStep[] = [
    step(
      "base",
      "اطلاعات پایه سالن",
      "نام و شهر الزامی است؛ نشانی و اطلاعات تکمیلی را می‌توان بعداً کامل کرد.",
      "/panel/$slug",
      true,
      baseDone,
      false,
      null,
      "نام یا شهر سالن خالی است",
    ),
    step(
      "salon-hours",
      "ساعات کاری سالن",
      "اگر محدودیت ساعت سالن فعال باشد، حداقل یک بازه کاری معتبر لازم است.",
      "/panel/$slug/hours",
      s.operatingHoursEnabled,
      salonHoursDone,
      false,
      null,
      "ساعات کاری سالن روشن است ولی هیچ بازه‌ای تنظیم نشده",
    ),
    step(
      "lines",
      "لاین‌های خدماتی",
      "گروه‌بندی خدمات: مو، ناخن، پوست و مانند آن.",
      "/panel/$slug/catalog",
      true,
      linesDone,
      false,
      null,
      "هنوز لاین فعالی تعریف نشده",
    ),
    step(
      "services",
      "خدمات سالن",
      "هر خدمت فعال باید به یک لاین فعال متصل باشد.",
      "/panel/$slug/catalog",
      true,
      servicesDone,
      s.activeServices > 0,
      linesDone ? null : "لاین‌های خدماتی",
      s.servicesWithoutLine > 0
        ? faNumber(s.servicesWithoutLine) + " خدمت به لاین وصل نیست"
        : "هنوز خدمت فعالی ثبت نشده",
      ["lines"],
    ),
    step(
      "specialists",
      "متخصصان",
      "حداقل یک متخصص فعال برای ارائه خدمات لازم است.",
      "/panel/$slug/catalog",
      true,
      specialistsDone,
      false,
      null,
      "هنوز متخصص فعالی ثبت نشده",
    ),
    step(
      "offers",
      "اتصال متخصص به خدمات",
      "هر خدمت قابل رزرو باید حداقل یک متخصص ارائه‌دهنده داشته باشد و هر متخصص فعال دست‌کم یک خدمت داشته باشد.",
      "/panel/$slug/catalog",
      true,
      offersDone,
      s.offers > 0,
      servicesDone && specialistsDone ? null : servicesDone ? "متخصصان" : "خدمات سالن",
      s.servicesWithoutSpecialist > 0
        ? faNumber(s.servicesWithoutSpecialist) + " خدمت متخصص ارائه‌دهنده ندارد"
        : s.specialistsWithoutOffer > 0
          ? faNumber(s.specialistsWithoutOffer) + " متخصص به هیچ خدمتی وصل نیست"
          : "هیچ اتصال فعالی بین متخصص و خدمت ثبت نشده",
      ["services", "specialists"],
    ),
    step(
      "stations",
      "منابع و ایستگاه‌ها",
      "صندلی، تخت و اتاق؛ اختیاری است. ثبت ایستگاه به‌تنهایی به معنی کنترل ظرفیت در موتور رزرو نیست.",
      "/panel/$slug/staff",
      false,
      s.stations > 0,
      false,
      null,
      "هنوز ایستگاه فعالی تعریف نشده",
    ),
    step(
      "prices",
      "قیمت، مدت و آماده‌سازی",
      "برای هر اتصال متخصص و خدمت، قیمت و مدت معتبر لازم است.",
      "/panel/$slug/prices",
      true,
      pricesDone,
      s.offers > 0,
      offersDone ? null : "اتصال متخصص به خدمات",
      s.offersWithoutPrice > 0 || s.offersWithoutDuration > 0
        ? [
            s.offersWithoutPrice > 0
              ? faNumber(s.offersWithoutPrice) + " اتصال قیمت معتبر ندارد"
              : "",
            s.offersWithoutDuration > 0
              ? faNumber(s.offersWithoutDuration) + " اتصال مدت معتبر ندارد"
              : "",
          ]
            .filter(Boolean)
            .join(" و ")
        : "قیمت یا مدت خدمات ثبت نشده",
      ["offers"],
    ),
    step(
      "specialist-hours",
      "ساعت کاری هفتگی متخصصان",
      "برای هر متخصص فعال حداقل یک بازه هفتگی معتبر لازم است.",
      "/panel/$slug/staff",
      true,
      hoursDone,
      s.workHourWeekdays > 0,
      specialistsDone ? null : "متخصصان",
      s.specialistsWithoutHours > 0
        ? faNumber(s.specialistsWithoutHours) + " متخصص ساعت کاری ندارد"
        : "ساعت کاری هفتگی ثبت نشده",
      ["specialists"],
    ),
    step(
      "calendar",
      "روزهای استثنایی متخصصان",
      "تغییر ساعت یا شیفت یک تاریخ مشخص؛ اختیاری.",
      "/panel/$slug/staff",
      false,
      s.dayOverrides > 0,
      false,
      null,
      "روز استثنایی ثبت نشده",
    ),
    step(
      "time-off",
      "مرخصی و عدم حضور",
      "با ثبت مرخصی، آن بازه از زمان‌های قابل رزرو متخصص برداشته می‌شود؛ اختیاری.",
      "/panel/$slug/staff",
      false,
      s.timeOffCount > 0,
      false,
      null,
      "هنوز مرخصی یا عدم حضور ثبت نشده",
    ),
    step(
      "members",
      "اعضا و نقش‌ها",
      "مالک یا دست‌کم یک عضو فعال؛ دعوت‌های پذیرفته‌نشده عضو فعال محسوب نمی‌شوند.",
      "/panel/$slug/members",
      true,
      membersDone,
      s.pendingInvites > 0,
      null,
      s.pendingInvites > 0
        ? faNumber(s.pendingInvites) + " دعوت در انتظار پاسخ است؛ هنوز عضو فعالی وجود ندارد"
        : "عضو فعالی در این سالن نیست",
    ),
    step(
      "booking-rules",
      "قواعد رزرو",
      "تنظیمات پایه رزرو و سیاست لغو. گام قدیمی ۱۵/۳۰ دقیقه‌ای دیگر محدودیت شروع نیست؛ موتور باید دقت یک‌دقیقه‌ای داشته باشد. افق و حداقل فاصله فعلاً از پیش‌فرض‌های فعلی استفاده می‌کنند.",
      "/panel/$slug",
      true,
      rulesDone,
      false,
      null,
      "تنظیمات پایه رزرو یا سیاست لغو معتبر نیست",
    ),
    step(
      "review",
      "بازبینی و تأیید انتشار",
      "تکمیل تنظیمات، تأیید مدیر مرکزی و فعال‌بودن سالن سه وضعیت جدا هستند.",
      "/panel/$slug",
      true,
      approvedAndActive,
      false,
      null,
      null,
    ),
  ];

  const requiredSteps = steps.filter((item) => item.required && item.key !== "review");
  const doneRequired = requiredSteps.filter((item) => item.status === "done").length;
  const blockedRequired = requiredSteps.filter((item) => item.status === "blocked").length;
  const totalRequired = requiredSteps.length;
  const setupComplete = doneRequired === totalRequired;

  const review = steps[steps.length - 1];
  if (review) {
    review.status = setupComplete
      ? approvedAndActive
        ? "done"
        : "in_progress"
      : blockedRequired > 0
        ? "blocked"
        : "incomplete";
    review.reason = setupComplete
      ? approvedAndActive
        ? null
        : reviewReason(s.salonStatus, s.salonActive)
      : blockedRequired > 0
        ? faNumber(blockedRequired) + " مرحله به دلیل پیش‌نیازهای ناقص مسدود است"
        : faNumber(totalRequired - doneRequired) +
          " مرحله از " +
          faNumber(totalRequired) +
          " باقی مانده";
  }

  return {
    percent: totalRequired === 0 ? 0 : Math.round((doneRequired / totalRequired) * 100),
    doneRequired,
    totalRequired,
    blockedRequired,
    setupComplete,
    approvedAndActive,
    steps,
  };
}
