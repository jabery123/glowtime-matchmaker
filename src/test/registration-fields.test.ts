import { describe, expect, it } from "vitest";
import phoneCases from "./fixtures/phone-cases.json";
import {
  missingSummary,
  canActivateAnother,
  changedSettings,
  cleanFieldValue,
  FIELD_KEY_PATTERN,
  isPermutation,
  labelOk,
  lockedSettings,
  MAX_ACTIVE_FIELDS,
  PHONE_PATTERN,
  reasonOk,
  requirementImpact,
  trimWs,
  valueProblem,
  type FieldSettings,
} from "@/lib/registration-fields";

describe("phone values: the shared cases (also run against PostgreSQL by check-0012)", () => {
  it.each(phoneCases)("$note: $input", (c) => {
    const cleaned = cleanFieldValue("phone", c.input);
    expect(cleaned).toBe(c.normalized);
    expect(valueProblem("phone", cleaned, []) === null).toBe(c.valid);
  });

  it("uses exactly ^\\+?[0-9]{5,20}$", () => {
    expect(PHONE_PATTERN.source).toBe("^\\+?[0-9]{5,20}$");
    expect(PHONE_PATTERN.test("+12345")).toBe(true);
    expect(PHONE_PATTERN.test("1+2345")).toBe(false);
  });

  it("stores Persian and Latin input the same way", () => {
    expect(cleanFieldValue("phone", "۰۹۱۲ ۳۴۵ ۶۷۸۹")).toBe(cleanFieldValue("phone", "09123456789"));
  });
});

describe("value rules per kind (mirror of registration_value_problem)", () => {
  it("accepts empty values for every kind", () => {
    for (const kind of [
      "text",
      "long_text",
      "phone",
      "email",
      "hours",
      "file",
      "image",
      "images",
    ] as const)
      expect(valueProblem(kind, "", [])).toBeNull();
  });

  it("limits text lengths in characters, not UTF-16 units", () => {
    expect(valueProblem("text", "ب".repeat(200), [])).toBeNull();
    expect(valueProblem("text", "ب".repeat(201), [])).toBe("too_long");
    expect(valueProblem("text", "😀".repeat(200), [])).toBeNull();
    expect(valueProblem("hours", "x".repeat(301), [])).toBe("too_long");
    expect(valueProblem("long_text", "x".repeat(2000), [])).toBeNull();
    expect(valueProblem("long_text", "x".repeat(2001), [])).toBe("too_long");
  });

  it("checks email addresses after trimming", () => {
    expect(valueProblem("email", cleanFieldValue("email", "  salon@example.ir "), [])).toBeNull();
    expect(valueProblem("email", "salon@example", [])).toBe("bad_email");
    expect(valueProblem("email", "a b@example.ir", [])).toBe("bad_email");
    expect(valueProblem("email", `${"a".repeat(116)}@x.ir`, [])).toBe("bad_email");
    expect(valueProblem("email", `${"a".repeat(115)}@x.ir`, [])).toBeNull();
  });

  it("refuses files for text kinds and text for file kinds", () => {
    expect(valueProblem("text", "x", ["s/a.png"])).toBe("files_not_allowed");
    expect(valueProblem("file", "x", [])).toBe("value_not_allowed");
    expect(valueProblem("file", "", ["s/a.pdf", "s/b.pdf"])).toBe("too_many_files");
    expect(valueProblem("image", "", ["s/a.png"])).toBeNull();
    expect(
      valueProblem(
        "images",
        "",
        Array.from({ length: 10 }, (_, i) => `s/${i}.png`),
      ),
    ).toBeNull();
    expect(
      valueProblem(
        "images",
        "",
        Array.from({ length: 11 }, (_, i) => `s/${i}.png`),
      ),
    ).toBe("too_many_files");
  });

  it("does not change text, long text or hours values", () => {
    expect(cleanFieldValue("text", " ۱۲ ")).toBe(" ۱۲ ");
    expect(cleanFieldValue("hours", "۹ تا ۲۰")).toBe("۹ تا ۲۰");
  });
});

describe("field settings", () => {
  it("locks name's activity and requirement, and privacy of owner, salon and file fields", () => {
    expect(lockedSettings({ key: "name", kind: "text", source: "salon" })).toEqual([
      "is_active",
      "required_to_submit",
      "is_private",
    ]);
    expect(lockedSettings({ key: "owner_mobile", kind: "phone", source: "owner" })).toEqual([
      "is_private",
    ]);
    expect(lockedSettings({ key: "logo", kind: "image", source: "value" })).toEqual(["is_private"]);
    expect(lockedSettings({ key: "opening_hours", kind: "hours", source: "value" })).toEqual([]);
  });

  const base: FieldSettings = {
    label: "مجوز",
    stage: "documents",
    required_to_submit: false,
    required_to_activate: false,
    needs_admin_review: true,
    is_private: true,
    is_active: true,
  };

  it("sends only what changed, label trimmed", () => {
    expect(changedSettings(base, { ...base, label: " مجوز " })).toEqual({});
    expect(changedSettings(base, { ...base, label: " مجوز فعالیت ", is_active: false })).toEqual({
      label: "مجوز فعالیت",
      is_active: false,
    });
  });

  it("needs every key exactly once to reorder", () => {
    expect(isPermutation(["b", "a"], ["a", "b"])).toBe(true);
    expect(isPermutation(["a", "a"], ["a", "b"])).toBe(false);
    expect(isPermutation(["a"], ["a", "b"])).toBe(false);
    expect(isPermutation(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(isPermutation(["a", "c"], ["a", "b"])).toBe(false);
  });

  it("needs a reason of 3..500 characters after trimming", () => {
    expect(reasonOk("")).toBe(false);
    expect(reasonOk("   ")).toBe(false);
    expect(reasonOk(" ab ")).toBe(false);
    expect(reasonOk("\u00a0ab\u3000")).toBe(false);
    expect(reasonOk("abc")).toBe(true);
    expect(reasonOk("x".repeat(500))).toBe(true);
    expect(reasonOk("x".repeat(501))).toBe(false);
    expect(trimWs("\u00a0 ok \ufeff")).toBe("ok");
  });

  it("checks keys and labels", () => {
    expect(FIELD_KEY_PATTERN.test("instagram_page")).toBe(true);
    expect(FIELD_KEY_PATTERN.test("Instagram")).toBe(false);
    expect(FIELD_KEY_PATTERN.test("a")).toBe(false);
    expect(labelOk("ا")).toBe(false);
    expect(labelOk("اینستاگرام")).toBe(true);
  });

  it("allows at most 60 active fields", () => {
    expect(MAX_ACTIVE_FIELDS).toBe(60);
    expect(canActivateAnother(59)).toBe(true);
    expect(canActivateAnother(60)).toBe(false);
  });
});

describe("what a requirement change means for existing salons", () => {
  const off = { required_to_submit: false, required_to_activate: false, is_active: true };
  const missing = { draft: 2, needs_completion: 1, pending_review: 3, approved: 4, suspended: 1 };

  it("names draft and pending requests, and says approved salons keep their status", () => {
    const lines = requirementImpact(off, { ...off, required_to_activate: true }, missing);
    expect(lines).toEqual([
      "۳ درخواست در انتظار بررسی تا تکمیل این مورد قابل تأیید نیستند.",
      "۵ سالن تأییدشده یا تعلیق‌شده این مورد را ندارند؛ وضعیت آن‌ها تغییر نمی‌کند.",
    ]);
    expect(requirementImpact(off, { ...off, required_to_submit: true }, missing)[0]).toContain(
      "۳ درخواست پیش‌نویس",
    );
  });

  it("says nothing when the requirement is removed or the field is switched off", () => {
    const on = { ...off, required_to_submit: true };
    expect(requirementImpact(on, off, missing)).toEqual([]);
    expect(requirementImpact(on, { ...on, is_active: false }, missing)).toEqual([]);
  });
});

describe("missingSummary", () => {
  it("lists the statuses with missing salons in status order, in Persian digits", () => {
    expect(missingSummary({ approved: 1, pending_review: 3, draft: 0 })).toBe(
      "۳ در انتظار بررسی، ۱ تأییدشده",
    );
    expect(missingSummary({})).toBe("");
  });
});
