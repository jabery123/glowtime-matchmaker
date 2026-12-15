/** Limits for what one specialist charges and needs for one service. The database repeats them as a CHECK. */
export const OFFER_LIMITS = {
  duration: { min: 5, max: 600 },
  cleanup: { min: 0, max: 120 },
  price: { min: 0, max: 1_000_000_000 },
} as const;

export type OfferValues = { duration: number; cleanup: number; price: number };
export type OfferField = keyof OfferValues;

/** Reads a whole number typed with Latin, Persian or Arabic digits and thousands separators; null when it is not one. */
export function parseWholeNumber(raw: string): number | null {
  const text = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s,٬،]/g, "");
  return /^\d{1,10}$/.test(text) ? Number(text) : null;
}

/** The first field outside its limits, or null when the values may be saved. */
export function offerProblem(values: OfferValues): OfferField | null {
  for (const field of ["duration", "cleanup", "price"] as const) {
    const value = values[field];
    const { min, max } = OFFER_LIMITS[field];
    if (!Number.isInteger(value) || value < min || value > max) return field;
  }
  return null;
}
