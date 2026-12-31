import { describe, expect, it, vi } from "vitest";
import { normalizePasswordDigits, signInWithAnyDigits } from "@/lib/password-rules";
import {
  changePassword,
  completePasswordRecovery,
  type PasswordAuth,
} from "@/lib/password-actions";
import { cleanMobile } from "@/lib/registration-rules";

describe("password digits from any keyboard", () => {
  it("maps Persian and Arabic digits only, keeping everything else", () => {
    expect(normalizePasswordDigits("Ab۱۲۳٤٥٦ !")).toBe("Ab123456 !");
    expect(normalizePasswordDigits("  رمز۹  ")).toBe("  رمز9  ");
    expect(normalizePasswordDigits("plain123")).toBe("plain123");
  });

  it("signs in with the normalized password first", async () => {
    const attempt = vi.fn(async (_pw: string) => ({ error: null }));
    await signInWithAnyDigits("pass۱۲۳۴", attempt);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(attempt).toHaveBeenCalledWith("pass1234");
  });

  it("falls back to the typed password for older Persian-digit passwords", async () => {
    const attempt = vi.fn(async (pw: string) =>
      pw === "pass۱۲۳۴" ? { error: null } : { error: { message: "Invalid login credentials" } },
    );
    const result = await signInWithAnyDigits("pass۱۲۳۴", attempt);
    expect(result.error).toBeNull();
    expect(attempt.mock.calls.map((c) => c[0])).toEqual(["pass1234", "pass۱۲۳۴"]);
  });

  it("does not retry ASCII passwords or non-credential errors", async () => {
    const bad = vi.fn(async () => ({ error: { message: "Invalid login credentials" } }));
    await signInWithAnyDigits("pass1234", bad);
    expect(bad).toHaveBeenCalledTimes(1);
    const net = vi.fn(async () => ({ error: { message: "network down" } }));
    await signInWithAnyDigits("pass۱۲۳۴", net);
    expect(net).toHaveBeenCalledTimes(1);
  });

  const auth = () => ({
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(async (_a: { password: string }) => ({ error: null })),
    signInWithPassword: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => ({ error: null })),
  });

  it("recovery and change store the ASCII form", async () => {
    const a = auth();
    await completePasswordRecovery(a as unknown as PasswordAuth, "new۱۲۳۴۵۶", "new١٢٣٤٥٦");
    expect(a.updateUser).toHaveBeenCalledWith({ password: "new123456" });
    const b = auth();

    await changePassword(
      b as unknown as PasswordAuth,
      { phone: "+989121234567" },
      "old۱۲۳۴۵۶",
      "new۱۲۳۴۵۶",
      "new123456",
    );
    expect(b.updateUser).toHaveBeenCalledWith({ password: "new123456" });
  });
});

describe("mobile digits from any keyboard", () => {
  it.each([
    "09121234567",
    "۰۹۱۲۱۲۳۴۵۶۷",
    "٠٩١٢١٢٣٤٥٦٧",
    "+98 912 123 4567",
    "0098-912-123-4567",
    "۹۱۲۱۲۳۴۵۶۷",
  ])("%s", (raw) => expect(cleanMobile(raw)).toBe("09121234567"));
  it("rejects a real mistake", () => expect(cleanMobile("۰۹۱۲۱۲۳")).toBeNull());
});
