import { describe, expect, it } from "vitest";
import { toPublicSuggestions } from "@/lib/public-plan";
import type { Suggestion } from "@/lib/scheduling/engine";

const suggestion: Suggestion = {
  day: "2026-12-17",
  start: 600,
  end: 720,
  total: 1500,
  waiting: 0,
  tags: ["soonest", "shortest"],
  items: [
    { serviceId: "hair", specialistId: "a", start: 600, end: 720, busyEnd: 735, price: 1000 },
    { serviceId: "nails", specialistId: "b", start: 600, end: 660, busyEnd: 660, price: 500 },
  ],
};

describe("public booking suggestions", () => {
  it("hides per-service durations and specialist busy-end details when the salon requests privacy", () => {
    const [result] = toPublicSuggestions([suggestion], false);
    expect(result).toBeDefined();
    expect(result?.end).toBeNull();
    expect(result?.tags).toEqual(["soonest"]);
    expect(result?.tags).not.toContain("shortest");
    expect(result?.items.map((item) => item.end)).toEqual([null, null]);
    expect(result?.parallel).toBe(true);
    expect(result).not.toHaveProperty("waiting");
    expect(result?.items[0]).not.toHaveProperty("busyEnd");
  });

  it("shows service end times when the salon allows durations, but never exposes cleanup occupancy", () => {
    const [result] = toPublicSuggestions([suggestion], true);
    expect(result?.end).toBe(720);
    expect(result?.tags).toContain("shortest");
    expect(result?.items.map((item) => item.end)).toEqual([720, 660]);
    expect(result?.items[0]).not.toHaveProperty("busyEnd");
    expect(result).not.toHaveProperty("waiting");
  });
});
