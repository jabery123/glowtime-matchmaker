import { useState } from "react";
import { ADMIN_EDITABLE, changedFields } from "@/lib/registration-rules";
import { inputClass, primaryButton } from "./AccountParts";

/**
 * The central admin's correction form for a salon's main details. Sends only what changed, and
 * always with a reason (stored in the audit log by admin_update_salon).
 */
export function SalonEditForm({
  initial,
  saving,
  onSave,
}: {
  initial: Record<string, string>;
  saving: boolean;
  onSave: (change: { fields: Record<string, string>; reason: string }) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(ADMIN_EDITABLE.map((f) => [f.key, initial[f.key] ?? ""])),
  );
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = changedFields(initial, values);
        if (Object.keys(fields).length === 0) {
          setProblem("چیزی تغییر نکرده است.");
          return;
        }
        if ((fields["name"] ?? "x ").length < 2) {
          setProblem("نام سالن دست‌کم ۲ نویسه است.");
          return;
        }
        if (reason.trim().length < 3) {
          setProblem("دلیل تغییر را بنویسید؛ در سابقه مدیریتی ثبت می‌شود.");
          return;
        }
        setProblem(null);
        onSave({ fields, reason: reason.trim() });
      }}
    >
      {ADMIN_EDITABLE.map((f) => (
        <label key={f.key} className="grid gap-1 text-sm font-bold">
          {f.label}
          {f.long ? (
            <textarea
              className={inputClass}
              rows={2}
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            />
          ) : (
            <input
              className={inputClass}
              dir={f.key === "phone" || f.key === "email" ? "ltr" : undefined}
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            />
          )}
        </label>
      ))}
      <label className="grid gap-1 text-sm font-bold">
        دلیل تغییر
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <button type="submit" disabled={saving} className={`${primaryButton} justify-self-start`}>
        {saving ? "در حال ذخیره…" : "ذخیره تغییرات"}
      </button>
    </form>
  );
}
