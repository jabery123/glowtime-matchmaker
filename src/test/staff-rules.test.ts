import { describe, expect, it } from "vitest";
import { canActOn, canView, cleanEmail, NO_PERMISSIONS, type Access } from "@/lib/staff-rules";

describe("staff access", () => {
  const manager: Access = { role: "manager" };
  const own: Access = {
    role: "specialist",
    specialistId: "sp1",
    permissions: { ...NO_PERMISSIONS, schedule: true },
  };
  it("lets a manager act on every specialist", () => {
    expect(canActOn(manager, "sp1", "services")).toBe(true);
    expect(canActOn(manager, "sp2", "timeOff")).toBe(true);
  });
  it("lets a specialist act only on own rows and only with the permission", () => {
    expect(canActOn(own, "sp1", "schedule")).toBe(true);
    expect(canActOn(own, "sp1", "services")).toBe(false);
    expect(canActOn(own, "sp2", "schedule")).toBe(false);
  });
  it("lets a specialist open only their own workspace", () => {
    expect(canView(own, "sp1")).toBe(true);
    expect(canView(own, "sp2")).toBe(false);
  });
});

describe("cleanEmail", () => {
  it("stores emails in lower case", () => {
    expect(cleanEmail("  Sara@Example.COM ")).toBe("sara@example.com");
  });
  it("rejects what is not an email", () => {
    expect(cleanEmail("sara")).toBeNull();
    expect(cleanEmail("sara@example")).toBeNull();
    expect(cleanEmail("a b@example.com")).toBeNull();
  });
});
