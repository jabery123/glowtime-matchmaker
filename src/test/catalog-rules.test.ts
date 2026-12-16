import { describe, expect, it } from "vitest";
import { cleanName, NAME_MAX } from "@/lib/catalog-rules";

describe("cleanName", () => {
  it("trims and collapses spaces", () => {
    expect(cleanName("  کوتاهی   مو ")).toBe("کوتاهی مو");
  });
  it("rejects empty and too long names", () => {
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("a".repeat(NAME_MAX))).toBe("a".repeat(NAME_MAX));
    expect(cleanName("a".repeat(NAME_MAX + 1))).toBeNull();
  });
});
