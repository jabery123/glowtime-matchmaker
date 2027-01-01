import { useState } from "react";
import { jalaliDateTime, jalaliLong, tehranDayOf } from "@/lib/format";
import { STATUS_LABEL as MEMBER_STATUS_LABEL } from "@/lib/membership-rules";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import {
  RESULT_ERROR,
  StatusBadge,
  inputClass,
  outlineButton,
  primaryButton,
} from "@/components/account/AccountParts";
import {
  ACTION_LABEL,
  actionsFor,
  describeMissing,
  isFileKind,
  needsReason,
  ROLE_LABEL,
  STATUS_LABEL,
  type ReviewAction,
  salonColumnValue,
  salonColumnValues,
} from "@/lib/registration-rules";
import { SalonEditForm } from "@/components/account/AdminParts";
import { editSalonAsAdmin, getAdminSalon, reviewSalon } from "@/lib/registration.functions";

export const Route = createFileRoute("/_authenticated/admin/salons/$salonId")({
  head: () => ({
    meta: [{ title: "بررسی سالن | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminSalon,
});

type Review = "pending" | "accepted" | "rejected";
const REVIEW_LABEL: Record<Review, string> = {
  pending: "بررسی‌نشده",
  accepted: "تأیید",
  rejected: "نیازمند اصلاح",
};

function AdminSalon() {
  const { salonId } = Route.useParams();
  const queryClient = useQueryClient();
  const review = useServerFn(reviewSalon);
  const edit = useServerFn(editSalonAsAdmin);
  const { data, isPending } = useQuery({
    queryKey: ["admin", "salon", salonId],
    queryFn: () => getAdminSalon({ data: { salonId } }),
  });
  const [note, setNote] = useState("");
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [reason, setReason] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });

  const decide = useMutation({
    mutationFn: (action: ReviewAction) => review({ data: { salonId, action, note } }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      setNote("");
      toast.success("ثبت شد");
      void refresh();
    },
  });
  const saveReviews = useMutation({
    mutationFn: () => edit({ data: { salonId, fields: {}, reviews, reason } }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      setReviews({});
      setReason("");
      toast.success("بررسی مدارک ثبت شد");
      void refresh();
    },
  });

  const saveEdit = useMutation({
    mutationFn: (change: { fields: Record<string, string>; reason: string }) =>
      edit({ data: { salonId, fields: change.fields, reviews: {}, reason: change.reason } }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      toast.success("اطلاعات سالن به‌روز شد");
      void refresh();
    },
  });

  if (isPending) return <p className="p-8 text-center">در حال بارگذاری…</p>;
  if (!data)
    return <p className="p-8 text-center">این سالن پیدا نشد یا به این بخش دسترسی ندارید.</p>;

  const s = data.salon;
  const valueOf = (key: string, source: string) =>
    (source === "owner"
      ? data.owner[key as "owner_name" | "owner_mobile"]
      : source === "salon"
        ? salonColumnValue(s, key)
        : data.values[key]?.value) || "—";
  const filled = (key: string, source: string) =>
    source === "value"
      ? !!data.values[key] &&
        (data.values[key]!.value.trim() !== "" || data.values[key]!.files.length > 0)
      : valueOf(key, source) !== "—";
  // Every field that needs review, from any source, plus any uploaded file, once it has a value.
  const reviewFields = data.fields.filter(
    (f) => (f.needsAdminReview || isFileKind(f.kind)) && filled(f.key, f.source),
  );
  const textFields = data.fields.filter((f) => !isFileKind(f.kind) && f.source === "value");
  const info: [string, string][] = [
    ["شهر", s.city],
    ["آدرس", s.address],
    ["تلفن", s.phone],
    ["ایمیل", s.email],
    ["توضیحات", s.description],
    ["نشانی صفحه", s.slug],
    ["تاریخ ثبت", jalaliLong(tehranDayOf(s.created_at))],
    ["آخرین تغییر", jalaliLong(tehranDayOf(s.updated_at))],
  ];

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 py-10">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        مدیریت مرکزی
      </Link>
      <div className="mt-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">{s.name}</h1>
        <StatusBadge status={s.status} />
      </div>

      <dl className="mt-6 grid gap-2 text-sm sm:grid-cols-2">
        {info.map(([k, v]) => (
          <div key={k} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-1 break-words">{v || "—"}</dd>
          </div>
        ))}
        {textFields.map((f) => (
          <div key={f.key} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="mt-1 break-words">{data.values[f.key]?.value || "—"}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-8">
        <h2 className="font-bold">مالک و اعضا</h2>
        <ul className="mt-3 grid gap-2 text-sm">
          {data.members.map((m) => (
            <li key={m.id} className="rounded-xl border p-3">
              <span className="font-bold">{ROLE_LABEL[m.role] ?? m.role}</span> ·{" "}
              {m.name || "بی‌نام"} · <span dir="ltr">{m.email ?? "—"}</span> ·{" "}
              <span dir="ltr">{m.phone ?? "بدون موبایل"}</span>
              {m.phone && (m.phoneVerified ? " (تأییدشده)" : " (تأییدنشده)")} ·{" "}
              {MEMBER_STATUS_LABEL[m.status as keyof typeof MEMBER_STATUS_LABEL] ?? m.status}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="font-bold">بررسی اطلاعات و مدارک</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          موارد نیازمند بررسی تا «تأیید» نشوند، سالن تأیید نمی‌شود؛ «نیازمند اصلاح» هم مانع تأیید
          است.
        </p>
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-6 text-amber-950">
          انتخاب وضعیت در فهرست به‌تنهایی ذخیره نمی‌شود. پس از انتخاب، دلیل بررسی را وارد کنید و
          «ثبت بررسی مدارک» را بزنید؛ سپس می‌توانید سالن را تأیید کنید. این بررسی دستی با تأیید
          پیامکی شماره موبایل متفاوت است.
        </p>
        {reviewFields.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">موردی برای بررسی ثبت نشده است.</p>
        ) : (
          <ul className="mt-3 grid gap-2 text-sm">
            {reviewFields.map((f) => {
              const files = data.values[f.key]?.files ?? [];
              return (
                <li key={f.key} className="rounded-xl border p-3">
                  <p className="font-bold">
                    {f.label}
                    {f.needsAdminReview && (
                      <span className="mr-2 text-xs text-muted-foreground">نیازمند بررسی</span>
                    )}
                  </p>
                  {files.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-3">
                      {files.map((path, i) =>
                        data.fileLinks[path] ? (
                          <a
                            key={path}
                            href={data.fileLinks[path]}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline"
                          >
                            فایل {i + 1}
                          </a>
                        ) : (
                          <span key={path} className="text-muted-foreground">
                            فایل {i + 1} (در دسترس نیست)
                          </span>
                        ),
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 break-words">
                      {valueOf(f.key, f.source)}
                      {f.key === "owner_mobile" &&
                        (data.owner.mobileVerified
                          ? " (تأییدشده با پیامک)"
                          : " (تأییدنشده با پیامک)")}
                    </p>
                  )}
                  <select
                    aria-label={`بررسی ${f.label}`}
                    className="mt-2 rounded-lg border bg-background px-2 py-1"
                    value={reviews[f.key] ?? data.reviews[f.key] ?? "pending"}
                    onChange={(e) =>
                      setReviews((r) => ({ ...r, [f.key]: e.target.value as Review }))
                    }
                  >
                    {(Object.keys(REVIEW_LABEL) as Review[]).map((r) => (
                      <option key={r} value={r}>
                        {REVIEW_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
        )}
        {Object.keys(reviews).length > 0 && (
          <div className="mt-3 flex gap-2">
            <input
              className={inputClass}
              placeholder="شرح بررسی (برای سابقه)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button
              className={outlineButton}
              disabled={reason.trim().length < 3 || saveReviews.isPending}
              onClick={() => saveReviews.mutate()}
            >
              ثبت بررسی مدارک
            </button>
          </div>
        )}
      </section>

      <section className="mt-8 rounded-2xl border bg-card p-5">
        <h2 className="font-bold">ویرایش اطلاعات سالن</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          فقط مدیر مرکزی. دلیل هر تغییر با مقدار قبلی و جدید در سابقه مدیریتی ثبت می‌شود.
        </p>
        <div className="mt-3">
          <SalonEditForm
            key={s.updated_at}
            initial={salonColumnValues(s)}
            saving={saveEdit.isPending}
            onSave={(change) => saveEdit.mutate(change)}
          />
        </div>
      </section>

      <section className="mt-8 rounded-2xl border bg-card p-5">
        <h2 className="font-bold">تصمیم</h2>
        {data.missingToApprove.length > 0 &&
          (s.status === "approved" || s.status === "suspended" ? (
            // 0012: field rules may change after approval; that never changes the salon's status.
            <p className="mt-2 text-sm text-muted-foreground">
              طبق قواعد فعلی فیلدها کامل نیست (روی وضعیت فعلی سالن اثری ندارد):{" "}
              {data.missingToApprove.map((t) => describeMissing(t, data.fields).text).join("، ")}
            </p>
          ) : (
            <p className="mt-2 text-sm text-destructive">
              پیش از تأیید لازم است:{" "}
              {data.missingToApprove.map((t) => describeMissing(t, data.fields).text).join("، ")}
            </p>
          ))}
        <textarea
          className={`${inputClass} mt-3`}
          rows={2}
          placeholder="دلیل یا پیام برای مالک (برای رد، درخواست تکمیل و تعلیق لازم است)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {actionsFor(s.status).map((a) => (
            <button
              key={a}
              className={a === "approve" || a === "reinstate" ? primaryButton : outlineButton}
              disabled={
                decide.isPending ||
                (needsReason(a) && note.trim().length < 3) ||
                (a === "approve" && Object.keys(reviews).length > 0)
              }
              onClick={() => decide.mutate(a)}
            >
              {ACTION_LABEL[a]}
            </button>
          ))}
          {actionsFor(s.status).length === 0 && (
            <p className="text-sm text-muted-foreground">در این وضعیت تصمیمی لازم نیست.</p>
          )}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-bold">سابقه وضعیت</h2>
        <ul className="mt-3 grid gap-2 text-sm">
          {data.history.map((h, i) => (
            <li key={i} className="rounded-xl border p-3">
              {h.from ? `${STATUS_LABEL[h.from]} ← ` : ""}
              {STATUS_LABEL[h.to]} · {h.by === "admin" ? "مدیر مرکزی" : "مالک"}
              {h.note && <span className="text-muted-foreground"> · {h.note}</span>}
              <span className="float-left text-xs text-muted-foreground">
                {jalaliDateTime(h.at)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="font-bold">رویدادهای مدیریتی</h2>
        <ul className="mt-3 grid gap-2 text-xs">
          {data.audit.map((a, i) => (
            <li key={i} dir="ltr" className="break-all rounded-xl border p-3 text-left">
              {jalaliDateTime(a.at)} · {a.action} · {a.detail}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
