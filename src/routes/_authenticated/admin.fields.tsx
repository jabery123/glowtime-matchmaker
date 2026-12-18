import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { RESULT_ERROR, outlineButton } from "@/components/account/AccountParts";
import { FieldEditForm, NewFieldForm, ReorderList } from "@/components/account/AdminFieldParts";
import { faNumber } from "@/lib/format";
import {
  KIND_LABEL,
  MAX_ACTIVE_FIELDS,
  missingSummary,
  SOURCE_LABEL,
} from "@/lib/registration-fields";
import {
  createRegistrationField,
  getAdminFields,
  reorderRegistrationFields,
  updateRegistrationField,
} from "@/lib/registration-fields.functions";
import type { FieldResult } from "@/lib/registration-fields.server";
import { STAGE_LABEL } from "@/lib/registration-rules";

export const Route = createFileRoute("/_authenticated/admin/fields")({
  head: () => ({
    meta: [
      { title: "فیلدهای ثبت‌نام | مدیریت مرکزی SalonOS" },
      { name: "description", content: "تعریف و تنظیم فیلدهای ثبت‌نام سالن‌ها." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminFields,
});

type Panel = { kind: "edit"; key: string } | { kind: "new" } | { kind: "order" } | null;

function AdminFields() {
  const queryClient = useQueryClient();
  const { data, isPending, isError } = useQuery({
    queryKey: ["admin", "fields"],
    queryFn: () => getAdminFields(),
  });
  const create = useServerFn(createRegistrationField);
  const update = useServerFn(updateRegistrationField);
  const reorder = useServerFn(reorderRegistrationFields);
  const [panel, setPanel] = useState<Panel>(null);
  const after = (r: FieldResult) => {
    if (!r.ok) {
      toast.error(RESULT_ERROR[r.reason]);
      return;
    }
    toast.success("ذخیره شد و در سابقه مدیریتی ثبت شد.");
    setPanel(null);
    void queryClient.invalidateQueries({ queryKey: ["admin", "fields"] });
  };
  const creating = useMutation({ mutationFn: create, onSuccess: after });
  const updating = useMutation({ mutationFn: update, onSuccess: after });
  const reordering = useMutation({ mutationFn: reorder, onSuccess: after });

  if (isError) return <Message text="بارگذاری نشد. صفحه را دوباره باز کنید." />;
  if (isPending) return <Message text="در حال بارگذاری…" />;
  if (data === null) return <Message text="این بخش فقط برای مدیر مرکزی SalonOS است." />;
  if (!data.ready)
    return <Message text="مدیریت فیلدها هنوز روی پایگاه داده فعال نشده است (Migration 0012)." />;

  const fields = data.fields;
  const activeCount = fields.filter((f) => f.is_active).length;
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-10">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        مدیریت مرکزی
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold">فیلدهای ثبت‌نام سالن</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        {faNumber(activeCount)} فیلد فعال از حداکثر {faNumber(MAX_ACTIVE_FIELDS)}. تغییر الزامات
        وضعیت هیچ سالنی را عوض نمی‌کند؛ فقط در ارسال یا تأیید بعدی حساب می‌شود. هر تغییر با دلیل در
        سابقه مدیریتی ثبت می‌شود.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={outlineButton} onClick={() => setPanel({ kind: "new" })}>
          افزودن فیلد
        </button>
        <button className={outlineButton} onClick={() => setPanel({ kind: "order" })}>
          تغییر ترتیب
        </button>
      </div>

      {panel?.kind === "new" && (
        <section className="mt-6 rounded-2xl border bg-card p-5">
          <h2 className="font-bold">فیلد تازه</h2>
          <div className="mt-3">
            <NewFieldForm
              existingKeys={fields.map((f) => f.key)}
              activeCount={activeCount}
              saving={creating.isPending}
              onSave={(f) => creating.mutate({ data: f })}
            />
          </div>
        </section>
      )}
      {panel?.kind === "order" && (
        <section className="mt-6 rounded-2xl border bg-card p-5">
          <h2 className="font-bold">ترتیب نمایش در فرم ثبت‌نام</h2>
          <div className="mt-3">
            <ReorderList
              fields={fields}
              saving={reordering.isPending}
              onSave={(change) => reordering.mutate({ data: change })}
            />
          </div>
        </section>
      )}

      <ul className="mt-6 grid gap-2">
        {fields.map((f) => (
          <li key={f.key} className="rounded-2xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className={f.is_active ? "font-bold" : "font-bold text-muted-foreground"}>
                  {f.label}
                </span>
                <span dir="ltr" className="mr-2 text-xs text-muted-foreground">
                  {f.key}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {KIND_LABEL[f.kind]} · {SOURCE_LABEL[f.source]} · {STAGE_LABEL[f.stage]} ·{" "}
                  {faNumber(f.value_count)} مقدار ثبت‌شده
                </span>
              </span>
              <button
                className={outlineButton}
                onClick={() =>
                  setPanel((p) =>
                    p?.kind === "edit" && p.key === f.key ? null : { kind: "edit", key: f.key },
                  )
                }
              >
                ویرایش
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1 text-xs">
              {!f.is_active && <Badge text="غیرفعال" />}
              {f.required_to_submit && <Badge text="لازم برای ارسال" />}
              {f.required_to_activate && <Badge text="لازم برای تأیید" />}
              {f.needs_admin_review && <Badge text="بررسی مدیر" />}
              <Badge text={f.is_private ? "خصوصی" : "عمومی"} />
            </div>
            {missingSummary(f.missing_by_status) && (
              <p className="mt-2 text-xs text-muted-foreground">
                سالن‌های بدون این مورد: {missingSummary(f.missing_by_status)}
              </p>
            )}
            {panel?.kind === "edit" && panel.key === f.key && (
              <div className="mt-4 border-t pt-4">
                <FieldEditForm
                  field={f}
                  activeCount={activeCount}
                  saving={updating.isPending}
                  onSave={(change) => updating.mutate({ data: { key: f.key, ...change } })}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}

function Badge({ text }: { text: string }) {
  return <span className="rounded-full bg-secondary px-2 py-0.5 font-bold">{text}</span>;
}

function Message({ text }: { text: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <p className="font-bold">{text}</p>
      <Link to="/admin" className="text-sm font-bold text-primary">
        مدیریت مرکزی
      </Link>
    </main>
  );
}
