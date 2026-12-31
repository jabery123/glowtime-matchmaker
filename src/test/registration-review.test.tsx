import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SalonEditForm } from "@/components/account/AdminParts";
import type { Database } from "@/integrations/supabase/types";
import { changedFields, describeMissing } from "@/lib/registration-rules";
import { adminEdit, loadOnboarding } from "@/lib/registration.server";

const SALON = "a0000000-0000-0000-0000-000000000001";
const fields = [
  { key: "owner_mobile", label: "موبایل مالک" },
  { key: "business_license", label: "مجوز فعالیت" },
];

describe("what blocks submission or approval (0008 tokens)", () => {
  it("keeps 'present' and 'verified' apart for the owner mobile", () => {
    expect(describeMissing("owner_mobile", fields)).toMatchObject({ reason: "missing" });
    expect(describeMissing("owner_mobile:not_reviewed", fields).text).toBe(
      "موبایل مالک: هنوز بررسی نشده است",
    );
    expect(describeMissing("owner_mobile:unverified", fields).text).toBe(
      "موبایل مالک: شماره موبایل تأیید نشده است",
    );
  });

  it("names documents that wait for review or were rejected", () => {
    expect(describeMissing("business_license:not_reviewed", fields).text).toBe(
      "مجوز فعالیت: هنوز بررسی نشده است",
    );
    expect(describeMissing("business_license:rejected", fields).reason).toBe("rejected");
  });
});

describe("admin edit of salon details", () => {
  const initial = {
    name: "سالن",
    city: "تبریز",
    address: "",
    phone: "",
    email: "",
    tagline: "",
    description: "",
  };

  it("sends only the fields that changed", () => {
    expect(changedFields(initial, { ...initial, city: " تهران ", name: "سالن" })).toEqual({
      city: "تهران",
    });
  });

  it("needs a reason, then saves the changed fields with it", () => {
    const onSave = vi.fn();
    render(<SalonEditForm initial={initial} saving={false} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("آدرس"), { target: { value: "خیابان ۱" } });
    fireEvent.click(screen.getByText("ذخیره تغییرات"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("دلیل تغییر");
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: "آدرس ناقص بود" } });
    fireEvent.click(screen.getByText("ذخیره تغییرات"));
    expect(onSave).toHaveBeenCalledWith({
      fields: { address: "خیابان ۱" },
      reason: "آدرس ناقص بود",
    });
  });

  it("refuses to save when nothing changed", () => {
    const onSave = vi.fn();
    render(<SalonEditForm initial={initial} saving={false} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: "check" } });
    fireEvent.click(screen.getByText("ذخیره تغییرات"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("goes through admin_update_salon only (the database checks the admin and audits)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const db = { rpc } as unknown as SupabaseClient<Database>;
    await adminEdit(db, {
      salonId: SALON,
      fields: { name: "نو" },
      reviews: { owner_mobile: "accepted" },
      reason: "fix",
    });
    expect(rpc).toHaveBeenCalledWith("admin_update_salon", {
      _salon: SALON,
      _fields: { name: "نو" },
      _reviews: { owner_mobile: "accepted" },
      _reason: "fix",
    });
  });
});

describe("reviews are read from one place for every field", () => {
  it("takes review states from salon_field_reviews, not from extra values", async () => {
    const tables: Record<string, unknown> = {
      salons: {
        id: SALON,
        name: "N",
        slug: "n",
        city: "",
        address: "",
        phone: "",
        email: "",
        description: "",
        tagline: "",
        status: "pending_review",
        review_note: "",
        created_at: "x",
        updated_at: "x",
        submitted_at: null,
      },
      salon_registration_fields: [],
      salon_registration_values: [
        {
          field_key: "business_license",
          value: "",
          file_paths: [`${SALON}/a.pdf`],
          review_state: "accepted",
        },
      ],
      salon_status_history: [],
      salon_field_reviews: [{ field_key: "owner_mobile", state: "rejected" }],
    };
    const chain = (t: string) => {
      const result = { data: tables[t] ?? null, error: null };
      const p: Record<string, unknown> = new Proxy(
        {},
        {
          get: (_x, prop: string) =>
            prop === "then"
              ? (res: (v: unknown) => void) => res(result)
              : prop === "maybeSingle"
                ? () => Promise.resolve(result)
                : () => p,
        },
      );
      return p;
    };
    const db = {
      from: chain,
      rpc: (name: string) =>
        Promise.resolve({ data: name === "is_salon_manager" ? true : [], error: null }),
    } as unknown as SupabaseClient<Database>;
    const data = await loadOnboarding(db, "n");
    expect(data?.reviews).toEqual({ owner_mobile: "rejected" });
  });
});
