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
  slotStepMin: number;
  cancelMinBefore: number | null;
  operatingHoursEnabled: boolean;
  salonHourDays: number;
  activeLines: number;
  activeServices: number;
  servicesWithoutLine: number;
  activeSpecialists: number;
  offers: number;
  offersWithoutPrice: number;
  specialistsWithoutOffer: number;
  specialistsWithoutHours: number;
  workHourDays: number;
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

export function computeSetup(snapshot: SetupSnapshot): SetupPlan {
  const s = snapshot;

  const baseDone = filled(s.name) && filled(s.city) && filled(s.address);
  const linesDone = s.activeLines > 0;
  const servicesDone = s.activeServices > 0 && s.servicesWithoutLine === 0;
  const specialistsDone = s.activeSpecialists > 0;
  const offersDone = s.offers > 0 && s.specialistsWithoutOffer === 0;
  const pricesDone = s.offers > 0 && s.offersWithoutPrice === 0;
  const hoursDone = specialistsDone && s.specialistsWithoutHours === 0 && s.workHourDays > 0;
  const membersDone = s.memberCount > 0;
  const rulesDone = s.slotStepMin > 0;

  const salonHoursDone = !s.operatingHoursEnabled || s.salonHourDays > 0;

  const steps: SetupStep[] = [
    step(
      "base",
      "اطلاعات پایه سالن",
      "نام، شهر و نشانی؛ چیزی که مشتری اول می‌بیند.",
      "/panel/$slug",
      true,
      baseDone,
      false,
      null,
      "نام، شهر یا نشانی سالن خالی است",
    ),
    step(
      "salon-hours",
      "ساعات کاری سالن",
      "اگر خاموش باشد، فقط ساعت کاری متخصص‌ها ملاک رزرو است.",
      "/panel/$slug/hours",
      s.operatingHoursEnabled,
      salonHoursDone,
      false,
      null,
      "ساعات کاری سالن روشن است ولی هیچ روزی تنظیم نشده",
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
      "هنوز لاینی تعریف نشده",
    ),
    step(
      "services",
      "خدمات سالن",
      "هر خدمت داخل یک لاین قرار می‌گیرد.",
      "/panel/$slug/catalog",
      true,
      servicesDone,
      s.activeServices > 0,
      linesDone ? null : "لاین‌های خدماتی",
      s.servicesWithoutLine > 0
        ? faNumber(s.servicesWithoutLine) + " خدمت به لاین وصل نیست"
        : "هنوز خدمتی ثبت نشده",
      ["lines"],
    ),
    step(
      "specialists",
      "متخصصان",
      "هر کس که نوبت می‌دهد، با ساعت کاری خودش.",
      "/panel/$slug/catalog",
      true,
      specialistsDone,
      false,
      null,
      "هنوز متخصصی ثبت نشده",
    ),
    step(
      "offers",
      "اتصال متخصص به خدمات",
      "بدون این اتصال، خدمت در رزرو مشتری دیده نمی‌شود.",
      "/panel/$slug/catalog",
      true,
      offersDone,
      s.offers > 0,
      servicesDone && specialistsDone ? null : servicesDone ? "متخصصان" : "خدمات سالن",
      s.specialistsWithoutOffer > 0
        ? faNumber(s.specialistsWithoutOffer) + " متخصص به هیچ خدمتی وصل نیست"
        : "هیچ خدمتی به متخصص وصل نشده",
      ["services", "specialists"],
    ),
    step(
      "stations",
      "منابع و ایستگاه‌ها",
      "صندلی، تخت و اتاق؛ اختیاری و مستقل از موتور رزرو فعلی.",
      "/panel/$slug/staff",
      false,
      s.stations > 0,
      false,
      null,
      "هنوز ایستگاهی تعریف نشده",
    ),
    step(
      "prices",
      "قیمت، مدت و آماده‌سازی",
      "برای هر متخصص و هر خدمت، جداگانه.",
      "/panel/$slug/prices",
      true,
      pricesDone,
      s.offers > 0,
      offersDone ? null : "اتصال متخصص به خدمات",
      s.offersWithoutPrice > 0
        ? faNumber(s.offersWithoutPrice) + " خدمت قیمت یا مدت ندارد"
        : "قیمت خدمات ثبت نشده",
      ["offers"],
    ),
    step(
      "specialist-hours",
      "ساعت کاری هفتگی متخصصان",
      "بازه‌های هر روز هفته؛ رزرو فقط داخل همین بازه‌ها ممکن است.",
      "/panel/$slug/catalog",
      true,
      hoursDone,
      s.workHourDays > 0,
      specialistsDone ? null : "متخصصان",
      s.specialistsWithoutHours > 0
        ? faNumber(s.specialistsWithoutHours) + " متخصص ساعت کاری ندارد"
        : "ساعت کاری هفتگی ثبت نشده",
      ["specialists"],
    ),
    step(
      "calendar",
      "روزهای استثنایی",
      "ساعتی متفاوت برای یک تاریخ مشخص؛ اختیاری.",
      "/panel/$slug/hours",
      false,
      s.dayOverrides > 0,
      false,
      null,
      "روز استثنایی ثبت نشده",
    ),
    step(
      "time-off",
      "مرخصی و عدم حضور",
      "با ثبت مرخصی، آن بازه از رزروها برداشته می‌شود؛ اختیاری.",
      "/panel/$slug/catalog",
      false,
      true,
      false,
      null,
      null,
    ),
    step(
      "members",
      "اعضا و نقش‌ها",
      "مالک، مدیر، پذیرش و متخصص؛ دسترسی هر کس جداست.",
      "/panel/$slug/members",
      true,
      membersDone,
      false,
      null,
      "عضو فعالی در این سالن نیست",
    ),
    step(
      "booking-rules",
      "قواعد رزرو",
      "گام زمانی و سیاست لغو؛ افق رزرو و حداقل فاصله تا نوبت هنوز ستون دیتابیس ندارند.",
      "/panel/$slug",
      true,
      rulesDone,
      false,
      null,
      "گام زمانی رزرو تنظیم نشده",
    ),
    step(
      "review",
      "بازبینی و آمادگی انتشار",
      "وقتی همه مراحل لازم سبز شوند، سالن آماده پذیرش رزرو است.",
      "/panel/$slug",
      true,
      false,
      false,
      null,
      null,
    ),
  ];

  const requiredSteps = steps.filter((item) => item.required && item.key !== "review");
  const doneRequired = requiredSteps.filter((item) => item.status === "done").length;
  const blockedRequired = requiredSteps.filter((item) => item.status === "blocked").length;
  const totalRequired = requiredSteps.length;
  const allDone = doneRequired === totalRequired;

  const review = steps[steps.length - 1];
  if (review) {
    review.status = allDone ? "done" : blockedRequired > 0 ? "blocked" : "incomplete";
    review.reason = allDone
      ? null
      : blockedRequired > 0
        ? faNumber(blockedRequired) + " مرحله به دلیل مرحله‌های قبلی مسدود است"
        : faNumber(totalRequired - doneRequired) + " مرحله از " + faNumber(totalRequired) + " مانده";
  }

  return {
    percent: totalRequired === 0 ? 0 : Math.round((doneRequired / totalRequired) * 100),
    doneRequired,
    totalRequired,
    blockedRequired,
    steps,
  };
}
