/** Life cycle of a visit. Shared by the panel UI and the server; the database repeats the final-state rule. */
export const BOOKING_STATUSES = [
  "confirmed",
  "checked_in",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

const NEXT: Record<BookingStatus, readonly BookingStatus[]> = {
  confirmed: ["checked_in", "no_show", "cancelled"],
  checked_in: ["in_progress", "completed", "cancelled"],
  in_progress: ["completed"],
  completed: [],
  cancelled: [],
  no_show: [],
};

/** Statuses a manager may move a visit to from its current one. */
export const nextStatuses = (current: BookingStatus) => NEXT[current];
export const canChangeStatus = (from: BookingStatus, to: BookingStatus) => NEXT[from].includes(to);
export const isBookingStatus = (value: string): value is BookingStatus =>
  (BOOKING_STATUSES as readonly string[]).includes(value);

/** How each status reads in the panel. */
export const STATUS_LABEL: Record<BookingStatus, string> = {
  confirmed: "ثبت‌شده",
  checked_in: "پذیرش شد",
  in_progress: "در حال انجام",
  completed: "انجام شد",
  cancelled: "لغو شد",
  no_show: "نیامد",
};
