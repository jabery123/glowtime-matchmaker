import { useState } from "react";
import { faNumber } from "@/lib/format";
import {
  canActivateAnother,
  changedSettings,
  FIELD_KEY_PATTERN,
  FIELD_KINDS,
  FIELD_STAGES,
  isFileKind,
  KIND_LABEL,
  labelOk,
  reasonOk,
  requirementImpact,
  trimWs,
  type FieldChanges,
  type FieldKind,
  type FieldSetting,
  type FieldSettings,
  type FieldStage,
} from "@/lib/registration-fields";
import { STAGE_LABEL, type SalonStatus } from "@/lib/registration-rules";
import { inputClass, outlineButton, primaryButton } from "./AccountParts";

/** What the admin screens need of a field (AdminField from the server, without server-only types). */
export type FieldView = FieldSettings & {
  key: string;
  kind: FieldKind;
  source: "salon" | "owner" | "value";
  value_count: number;
  missing_by_status: Partial<Record<SalonStatus, number>>;
  locked: FieldSetting[];
};

const FLAG_LABEL: Record<Exclude<FieldSetting, "label" | "stage">, string> = {
  required_to_submit: "لازم برای ارسال درخواست",
  required_to_activate: "لازم برای تأیید سالن",
  needs_admin_review: "نیاز به بررسی مدیر مرکزی",
  is_private: "خصوصی (برای مشتریان نمایش داده نمی‌شود)",
  is_active: "فعال",
};
const FLAGS = Object.keys(FLAG_LABEL) as (keyof typeof FLAG_LABEL)[];
const LOCK_NOTE: Partial<Record<FieldSetting, string>> = {
  is_active: "نام سالن همیشه فعال است.",
  required_to_submit: "نام سالن همیشه برای ارسال لازم است.",
  is_private: "خصوصی/عمومی بودن این فیلد ثابت است.",
};

function ReasonInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="grid gap-1 text-sm font-bold">
      دلیل تغییر
      <input
        className={inputClass}
        value={value}
        placeholder="حداقل ۳ نویسه؛ در سابقه مدیریتی ثبت می‌شود"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

/**
 * Edit one field's label, stage and flags, with a reason. Locked settings are shown but cannot be
 * changed; the impact of a requirement change on existing salons is shown before saving.
 */
export function FieldEditForm({
  field,
  activeCount,
  saving,
  onSave,
}: {
  field: FieldView;
  activeCount: number;
  saving: boolean;
  onSave: (change: { changes: FieldChanges; reason: string }) => void;
}) {
  const initial: FieldSettings = {
    label: field.label,
    stage: field.stage,
    required_to_submit: field.required_to_submit,
    required_to_activate: field.required_to_activate,
    needs_admin_review: field.needs_admin_review,
    is_private: field.is_private,
    is_active: field.is_active,
  };
  const [edited, setEdited] = useState<FieldSettings>(initial);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const changes = changedSettings(initial, edited);
  const impact = requirementImpact(initial, edited, field.missing_by_status);
  const deactivating = initial.is_active && !edited.is_active;
  const isLocked = (s: FieldSetting) => field.locked.includes(s);

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (Object.keys(changes).length === 0) return setProblem("چیزی تغییر نکرده است.");
        if (!labelOk(edited.label)) return setProblem("عنوان فیلد ۲ تا ۸۰ نویسه است.");
        if (!initial.is_active && edited.is_active && !canActivateAnother(activeCount))
          return setProblem("حداکثر ۶۰ فیلد فعال مجاز است؛ ابتدا فیلد دیگری را غیرفعال کنید.");
        if (!reasonOk(reason)) return setProblem("دلیل تغییر را بنویسید (۳ تا ۵۰۰ نویسه).");
        setProblem(null);
        onSave({ changes, reason: trimWs(reason) });
      }}
    >
      <label className="grid gap-1 text-sm font-bold">
        عنوان فیلد
        <input
          className={inputClass}
          value={edited.label}
          onChange={(e) => setEdited((v) => ({ ...v, label: e.target.value }))}
        />
      </label>
      <label className="grid gap-1 text-sm font-bold">
        مرحله
        <select
          className={inputClass}
          value={edited.stage}
          onChange={(e) => setEdited((v) => ({ ...v, stage: e.target.value as FieldStage }))}
        >
          {FIELD_STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      {FLAGS.map((flag) => (
        <label key={flag} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={edited[flag]}
            disabled={isLocked(flag)}
            onChange={(e) => setEdited((v) => ({ ...v, [flag]: e.target.checked }))}
          />
          {FLAG_LABEL[flag]}
          {isLocked(flag) && (
            <span className="text-xs text-muted-foreground">({LOCK_NOTE[flag]})</span>
          )}
        </label>
      ))}
      {deactivating && field.value_count > 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-900">
          {faNumber(field.value_count)} سالن برای این فیلد مقدار ثبت کرده‌اند. مقدارها حذف نمی‌شوند
          و با فعال‌سازی دوباره برمی‌گردند.
        </p>
      )}
      {impact.length > 0 && (
        <ul className="grid gap-1 rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-900">
          {impact.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <ReasonInput value={reason} onChange={setReason} />
      <Problem text={problem} />
      <button
        type="submit"
        disabled={saving || !reasonOk(reason)}
        className={`${primaryButton} justify-self-start`}
      >
        {saving ? "در حال ذخیره…" : "ذخیره تغییرات"}
      </button>
    </form>
  );
}

export type NewField = {
  key: string;
  label: string;
  kind: FieldKind;
  stage: FieldStage;
  requiredToSubmit: boolean;
  requiredToActivate: boolean;
  needsAdminReview: boolean;
  isPrivate: boolean;
  reason: string;
};

/** Define a new extra field (always stored per salon as an extra value). */
export function NewFieldForm({
  existingKeys,
  activeCount,
  saving,
  onSave,
}: {
  existingKeys: string[];
  activeCount: number;
  saving: boolean;
  onSave: (field: NewField) => void;
}) {
  const [f, setF] = useState<NewField>({
    key: "",
    label: "",
    kind: "text",
    stage: "profile",
    requiredToSubmit: false,
    requiredToActivate: false,
    needsAdminReview: false,
    isPrivate: true,
    reason: "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const fileKind = isFileKind(f.kind);
  const full = !canActivateAnother(activeCount);
  const set = (patch: Partial<NewField>) => setF((v) => ({ ...v, ...patch }));

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const key = f.key.trim();
        if (!FIELD_KEY_PATTERN.test(key))
          return setProblem(
            "شناسه با حرف کوچک لاتین شروع شود و فقط a-z، 0-9 و _ داشته باشد (۲ تا ۴۱ نویسه).",
          );
        if (existingKeys.includes(key)) return setProblem("این شناسه قبلاً استفاده شده است.");
        if (!labelOk(f.label)) return setProblem("عنوان فیلد ۲ تا ۸۰ نویسه است.");
        if (full)
          return setProblem("حداکثر ۶۰ فیلد فعال مجاز است؛ ابتدا فیلد دیگری را غیرفعال کنید.");
        if (!reasonOk(f.reason)) return setProblem("دلیل تغییر را بنویسید (۳ تا ۵۰۰ نویسه).");
        setProblem(null);
        onSave({
          ...f,
          key,
          label: trimWs(f.label),
          isPrivate: fileKind ? true : f.isPrivate,
          reason: trimWs(f.reason),
        });
      }}
    >
      <label className="grid gap-1 text-sm font-bold">
        شناسه لاتین (بعداً قابل تغییر نیست)
        <input
          className={inputClass}
          dir="ltr"
          placeholder="instagram_page"
          value={f.key}
          onChange={(e) => set({ key: e.target.value })}
        />
      </label>
      <label className="grid gap-1 text-sm font-bold">
        عنوان فیلد
        <input
          className={inputClass}
          value={f.label}
          onChange={(e) => set({ label: e.target.value })}
        />
      </label>
      <label className="grid gap-1 text-sm font-bold">
        نوع (بعداً قابل تغییر نیست)
        <select
          className={inputClass}
          value={f.kind}
          onChange={(e) => {
            const kind = e.target.value as FieldKind;
            set({ kind, isPrivate: isFileKind(kind) ? true : f.isPrivate });
          }}
        >
          {FIELD_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-bold">
        مرحله
        <select
          className={inputClass}
          value={f.stage}
          onChange={(e) => set({ stage: e.target.value as FieldStage })}
        >
          {FIELD_STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      {(
        [
          ["requiredToSubmit", "required_to_submit"],
          ["requiredToActivate", "required_to_activate"],
          ["needsAdminReview", "needs_admin_review"],
        ] as const
      ).map(([k, label]) => (
        <label key={k} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f[k]} onChange={(e) => set({ [k]: e.target.checked })} />
          {FLAG_LABEL[label]}
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          aria-label={FLAG_LABEL.is_private}
          checked={fileKind ? true : f.isPrivate}
          disabled={fileKind}
          onChange={(e) => set({ isPrivate: e.target.checked })}
        />
        {FLAG_LABEL.is_private}
        {fileKind && (
          <span className="text-xs text-muted-foreground">(فایل‌ها همیشه خصوصی‌اند)</span>
        )}
      </label>
      {!fileKind && !f.isPrivate && (
        <p className="text-xs leading-6 text-muted-foreground">
          مقدار فیلد عمومی پس از تأیید سالن برای همه قابل خواندن است.
        </p>
      )}
      <ReasonInput value={f.reason} onChange={(reason) => set({ reason })} />
      <Problem text={problem} />
      <button
        type="submit"
        disabled={saving || full || !reasonOk(f.reason)}
        className={`${primaryButton} justify-self-start`}
      >
        {saving ? "در حال ذخیره…" : "افزودن فیلد"}
      </button>
    </form>
  );
}

/** Move fields up or down, then save the whole order at once with a reason. */
export function ReorderList({
  fields,
  saving,
  onSave,
}: {
  fields: Pick<FieldView, "key" | "label" | "stage" | "is_active">[];
  saving: boolean;
  onSave: (change: { keys: string[]; reason: string }) => void;
}) {
  const [order, setOrder] = useState(() => fields.map((f) => f.key));
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const changed = order.some((k, i) => k !== fields[i]?.key);
  const move = (i: number, by: -1 | 1) =>
    setOrder((o) => {
      const j = i + by;
      if (j < 0 || j >= o.length) return o;
      const next = [...o];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed) return setProblem("ترتیب تغییر نکرده است.");
        if (!reasonOk(reason)) return setProblem("دلیل تغییر را بنویسید (۳ تا ۵۰۰ نویسه).");
        setProblem(null);
        onSave({ keys: order, reason: trimWs(reason) });
      }}
    >
      <ol className="grid gap-1">
        {order.map((key, i) => {
          const f = byKey.get(key);
          return (
            <li
              key={key}
              className="flex items-center justify-between gap-2 rounded-xl border p-2 text-sm"
            >
              <span className={f?.is_active ? "" : "text-muted-foreground line-through"}>
                {faNumber(i + 1)}. {f?.label ?? key}
                <span className="mr-2 text-xs text-muted-foreground">
                  {f ? STAGE_LABEL[f.stage] : ""}
                </span>
              </span>
              <span className="flex gap-1">
                <button
                  type="button"
                  aria-label={`بالا بردن ${f?.label ?? key}`}
                  className={outlineButton}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`پایین بردن ${f?.label ?? key}`}
                  className={outlineButton}
                  disabled={i === order.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <ReasonInput value={reason} onChange={setReason} />
      <Problem text={problem} />
      <button
        type="submit"
        disabled={saving || !changed || !reasonOk(reason)}
        className={`${primaryButton} justify-self-start`}
      >
        {saving ? "در حال ذخیره…" : "ذخیره ترتیب"}
      </button>
    </form>
  );
}
