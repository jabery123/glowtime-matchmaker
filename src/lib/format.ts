const number = new Intl.NumberFormat("fa-IR");
const twoDigits = new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false });
const longDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const longDayWithYear = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  weekday: "long",
  year: "numeric",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const weekdayName = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  weekday: "short",
  timeZone: "UTC",
});
const dayOfMonth = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  day: "numeric",
  timeZone: "UTC",
});
const monthName = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  month: "short",
  timeZone: "UTC",
});

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

export const faNumber = (n: number) => number.format(n);
export const toman = (n: number) => `${number.format(n)} تومان`;
export const clock = (minute: number) =>
  `${twoDigits.format(Math.floor(minute / 60))}:${twoDigits.format(minute % 60)}`;
export const minutesText = (m: number) => {
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${faNumber(rest)} دقیقه`;
  return rest === 0 ? `${faNumber(h)} ساعت` : `${faNumber(h)} ساعت و ${faNumber(rest)} دقیقه`;
};
export const jalaliLong = (day: string) => longDay.format(asDate(day));
/** CRM date label with the Jalali year, without changing existing shared date labels. */
export const jalaliLongWithYear = (day: string) => longDayWithYear.format(asDate(day));
/** Convert ASCII digits in a phone string to Persian digits without losing leading zeroes. */
export const faDigits = (value: string) =>
  value.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
export const jalaliParts = (day: string) => ({
  weekday: weekdayName.format(asDate(day)),
  day: dayOfMonth.format(asDate(day)),
  month: monthName.format(asDate(day)),
});

/** Turns Persian or Arabic digits into Latin ones and strips separators. */
export const normalizePhone = (raw: string) =>
  raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s-]/g, "")
    .replace(/^\+98/, "0");

/** The Tehran calendar day (UTC+3:30, no daylight saving) of a timestamp, as YYYY-MM-DD. */
export const tehranDayOf = (iso: string) =>
  new Date(Date.parse(iso) + 210 * 60_000).toISOString().slice(0, 10);

/** Today's date in Tehran (UTC+3:30, no daylight saving), as YYYY-MM-DD. */
export const tehranToday = () => new Date(Date.now() + 210 * 60_000).toISOString().slice(0, 10);
/** The date `days` after (or before) a YYYY-MM-DD day. */
export const shiftDay = (day: string, days: number) =>
  new Date(asDate(day).getTime() + days * 86_400_000).toISOString().slice(0, 10);

const dateTime = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
export const jalaliDateTime = (iso: string) => dateTime.format(new Date(iso));
