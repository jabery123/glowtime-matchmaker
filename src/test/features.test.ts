import { describe, expect, it } from "vitest";
import { isFeatureEnabled, parseFeatures } from "@/lib/features";

describe("feature flags", () => {
  it("is off when nothing is listed", () => {
    expect(parseFeatures(undefined).size).toBe(0);
    expect(parseFeatures("").size).toBe(0);
  });
  it("turns on only known keys, ignoring case and spaces", () => {
    expect([...parseFeatures(" CRM , sms, ")]).toEqual(["crm"]);
  });
  it("CRM is off in the default build (no VITE_SALONOS_FEATURES)", () => {
    expect(isFeatureEnabled("crm")).toBe(false);
  });
});
