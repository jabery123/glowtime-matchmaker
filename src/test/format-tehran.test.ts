import { describe, expect, it } from "vitest";
import { jalaliLong, tehranDayOf } from "@/lib/format";

describe("tehranDayOf", () => {
  it("uses the Tehran calendar day, not the UTC one", () => {
    // 21:00 UTC on Dec 20 is 00:30 on Dec 21 in Tehran.
    expect(tehranDayOf("2026-12-20T21:00:00Z")).toBe("2026-12-21");
    expect(tehranDayOf("2026-12-20T20:29:00+00:00")).toBe("2026-12-20");
    expect(tehranDayOf("2026-12-20T23:59:00+03:30")).toBe("2026-12-20");
  });

  it("feeds the Jalali label of the right day", () => {
    expect(jalaliLong(tehranDayOf("2026-12-20T21:00:00Z"))).toBe(jalaliLong("2026-12-21"));
  });
});
