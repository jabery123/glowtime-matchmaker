import type { Suggestion } from "./scheduling/engine";

/** Customer-safe suggestion shape. Never expose specialist occupancy or cleanup details. */
export type PublicSuggestion = Omit<Suggestion, "items" | "waiting" | "end" | "tags"> & {
  end: number | null;
  tags: Suggestion["tags"];
  items: {
    serviceId: string;
    specialistId: string;
    start: number;
    /** Null when the salon keeps service durations private. */
    end: number | null;
    price: number;
  }[];
  /** Computed on the server before private item end times are removed. */
  parallel: boolean;
};

/**
 * Removes internal scheduling data before suggestions cross the server boundary.
 * The visit's aggregate end remains available as the approximate end shown to customers.
 */
export function toPublicSuggestions(
  suggestions: Suggestion[],
  showDurations: boolean,
): PublicSuggestion[] {
  return suggestions.map(({ items, waiting: _waiting, ...plan }) => ({
    ...plan,
    end: showDurations ? plan.end : null,
    tags: showDurations ? plan.tags : plan.tags.filter((tag) => tag !== "shortest"),
    parallel: items.some((a, i) =>
      items.some((b, j) => i < j && a.start < b.end && b.start < a.end),
    ),
    items: items.map(({ serviceId, specialistId, start, end, price }) => ({
      serviceId,
      specialistId,
      start,
      end: showDurations ? end : null,
      price,
    })),
  }));
}
