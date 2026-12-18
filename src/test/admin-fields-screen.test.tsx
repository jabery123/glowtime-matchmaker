import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  FieldEditForm,
  NewFieldForm,
  ReorderList,
  type FieldView,
} from "@/components/account/AdminFieldParts";

const field = (over: Partial<FieldView> = {}): FieldView => ({
  key: "business_license",
  label: "مجوز فعالیت",
  kind: "file",
  source: "value",
  stage: "documents",
  required_to_submit: false,
  required_to_activate: false,
  needs_admin_review: true,
  is_private: true,
  is_active: true,
  value_count: 2,
  missing_by_status: { pending_review: 3, approved: 4 },
  locked: ["is_private"],
  ...over,
});

describe("field edit form", () => {
  it("keeps save disabled until there is a reason, then sends only the change", () => {
    const onSave = vi.fn();
    render(<FieldEditForm field={field()} activeCount={13} saving={false} onSave={onSave} />);
    fireEvent.click(screen.getByLabelText("لازم برای تأیید سالن"));
    const save = screen.getByText("ذخیره تغییرات");
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: "ab" } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: " مدرک لازم است " } });
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith({
      changes: { required_to_activate: true },
      reason: "مدرک لازم است",
    });
  });

  it("shows the impact on pending and approved salons before saving", () => {
    render(<FieldEditForm field={field()} activeCount={13} saving={false} onSave={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("لازم برای تأیید سالن"));
    expect(
      screen.getByText(/درخواست در انتظار بررسی تا تکمیل این مورد قابل تأیید نیستند/),
    ).toBeTruthy();
    expect(screen.getByText(/وضعیت آن‌ها تغییر نمی‌کند/)).toBeTruthy();
  });

  it("warns that values are kept when a used field is switched off", () => {
    render(<FieldEditForm field={field()} activeCount={13} saving={false} onSave={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("فعال"));
    expect(screen.getByText(/مقدارها حذف نمی‌شوند/)).toBeTruthy();
  });

  it("disables locked settings (name: active and required; files: private)", () => {
    render(
      <FieldEditForm
        field={field({
          key: "name",
          kind: "text",
          source: "salon",
          required_to_submit: true,
          is_private: false,
          locked: ["is_active", "required_to_submit", "is_private"],
        })}
        activeCount={13}
        saving={false}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/^فعال/)).toBeDisabled();
    expect(screen.getByLabelText(/لازم برای ارسال درخواست/)).toBeDisabled();
    expect(screen.getByLabelText(/خصوصی/)).toBeDisabled();
    expect(screen.getByLabelText(/لازم برای تأیید سالن/)).not.toBeDisabled();
  });

  it("refuses to switch a field back on when 60 are active", () => {
    const onSave = vi.fn();
    render(
      <FieldEditForm
        field={field({ is_active: false })}
        activeCount={60}
        saving={false}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByLabelText("فعال"));
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: "دوباره لازم شد" } });
    fireEvent.click(screen.getByText("ذخیره تغییرات"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("حداکثر ۶۰ فیلد فعال");
  });
});

describe("new field form", () => {
  it("keeps file kinds private", () => {
    render(<NewFieldForm existingKeys={[]} activeCount={13} saving={false} onSave={vi.fn()} />);
    const privacy = screen.getByLabelText(/خصوصی/);
    fireEvent.click(privacy);
    expect(privacy).not.toBeChecked();
    fireEvent.change(screen.getByLabelText(/نوع/), { target: { value: "file" } });
    expect(screen.getByLabelText(/خصوصی/)).toBeChecked();
    expect(screen.getByLabelText(/خصوصی/)).toBeDisabled();
  });

  it("checks the key and sends the field with its reason", () => {
    const onSave = vi.fn();
    render(
      <NewFieldForm existingKeys={["logo"]} activeCount={13} saving={false} onSave={onSave} />,
    );
    fireEvent.change(screen.getByLabelText(/شناسه لاتین/), { target: { value: "logo" } });
    fireEvent.change(screen.getByLabelText("عنوان فیلد"), { target: { value: "صفحه اینستاگرام" } });
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: "نیاز بازاریابی" } });
    fireEvent.click(screen.getByText("افزودن فیلد"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("قبلاً استفاده شده");
    fireEvent.change(screen.getByLabelText(/شناسه لاتین/), { target: { value: "instagram" } });
    fireEvent.click(screen.getByText("افزودن فیلد"));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "instagram",
        label: "صفحه اینستاگرام",
        kind: "text",
        isPrivate: true,
        reason: "نیاز بازاریابی",
      }),
    );
  });

  it("cannot add a field when 60 are active", () => {
    render(<NewFieldForm existingKeys={[]} activeCount={60} saving={false} onSave={vi.fn()} />);
    expect(screen.getByText("افزودن فیلد")).toBeDisabled();
  });
});

describe("reorder list", () => {
  it("moves a field and saves the full order with a reason", () => {
    const onSave = vi.fn();
    const fields = [
      { key: "name", label: "نام سالن", stage: "signup" as const, is_active: true },
      { key: "city", label: "شهر", stage: "signup" as const, is_active: true },
      { key: "logo", label: "لوگو", stage: "profile" as const, is_active: false },
    ];
    render(<ReorderList fields={fields} saving={false} onSave={onSave} />);
    expect(screen.getByText("ذخیره ترتیب")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("بالا بردن لوگو"));
    fireEvent.change(screen.getByLabelText("دلیل تغییر"), { target: { value: "لوگو مهم‌تر است" } });
    fireEvent.click(screen.getByText("ذخیره ترتیب"));
    expect(onSave).toHaveBeenCalledWith({
      keys: ["name", "logo", "city"],
      reason: "لوگو مهم‌تر است",
    });
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items[1]).toHaveTextContent("لوگو");
  });
});
