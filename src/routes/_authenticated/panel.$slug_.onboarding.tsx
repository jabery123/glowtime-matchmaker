import { useState } from "react";
import { jalaliDateTime } from "@/lib/format";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { changeSalonMember } from "@/lib/membership.functions";
import { RESULT_TEXT as MEMBER_RESULT_TEXT } from "@/lib/membership-rules";
import {
  RESULT_ERROR,
  StatusBadge,
  inputClass,
  outlineButton,
  primaryButton,
} from "@/components/account/AccountParts";
import { supabase } from "@/integrations/supabase/client";
import { normalizePhone } from "@/lib/format";
import {
  cleanFieldValue,
  PROBLEM_LABEL,
  valueProblem,
  type ValueProblem,
} from "@/lib/registration-fields";
import {
  describeMissing,
  filePath,
  isFileKind,
  isSalonColumn,
  cleanMobile,
  salonColumnValue,
  salonColumnValues,
  MAX_UPLOAD_BYTES,
  ownerCanEdit,
  STAGE_LABEL,
  STATUS_LABEL,
  UPLOAD_TYPES,
  type FieldRule,
} from "@/lib/registration-rules";
import { getOnboarding, sendForReview, updateOnboarding } from "@/lib/registration.functions";

const onboardingQuery = (slug: string) =>
  queryOptions({
    queryKey: ["onboarding", slug],
    queryFn: () => getOnboarding({ data: { slug } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/onboarding")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(onboardingQuery(params.slug)),
  head: () => ({
    meta: [
      { title: "تکمیل ثبت‌نام سالن | SalonOS" },
      { name: "description", content: "تکمیل اطلاعات و ارسال درخواست فعالیت سالن." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Onboarding,
});

type Data = NonNullable<Awaited<ReturnType<typeof getOnboarding>>>;
const STAGES: FieldRule["stage"][] = ["signup", "profile", "documents"];

function Onboarding() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(onboardingQuery(slug));
  if (!data)
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
        <h1 className="text-xl font-bold">به این سالن دسترسی ندارید</h1>
        <Link to="/panel" className="text-sm font-bold text-primary">
          حساب من
        </Link>
      </main>
    );
  return <OnboardingForm key={data.salon.updated_at} slug={slug} data={data} />;
}

function OnboardingForm({ slug, data }: { slug: string; data: Data }) {
  const queryClient = useQueryClient();
  const save = useServerFn(updateOnboarding);
  const submit = useServerFn(sendForReview);
  const editable = ownerCanEdit(data.salon.status);
  const salon = salonColumnValues(data.salon);
  const [salonValues, setSalonValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      data.fields
        .filter((f) => f.source === "salon")
        .map((f) => [f.key, salonColumnValue(salon, f.key)]),
    ),
  );
  const [extra, setExtra] = useState<Record<string, { value: string; files: string[] }>>(() =>
    Object.fromEntries(
      data.fields
        .filter((f) => f.source === "value")
        .map((f) => [
          f.key,
          { value: data.values[f.key]?.value ?? "", files: data.values[f.key]?.files ?? [] },
        ]),
    ),
  );
  const [uploading, setUploading] = useState<string | null>(null);
  // 0012: the same kind rules as the server and the database, shown next to each field.
  const problems: Record<string, ValueProblem> = {};
  for (const f of data.fields) {
    const problem =
      f.source === "value"
        ? valueProblem(
            f.kind,
            cleanFieldValue(f.kind, extra[f.key]?.value ?? ""),
            extra[f.key]?.files ?? [],
          )
        : f.source === "salon" && f.kind === "phone"
          ? valueProblem("phone", normalizePhone(salonValues[f.key] ?? ""), [])
          : null;
    if (problem) problems[f.key] = problem;
  }
  const hasProblems = Object.keys(problems).length > 0;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["onboarding", slug] });

  const saving = useMutation({
    mutationFn: () =>
      save({
        data: {
          slug,
          fields: Object.fromEntries(Object.entries(salonValues).filter(([k]) => isSalonColumn(k))),
          values: extra,
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      toast.success("ذخیره شد");
      void refresh();
    },
  });
  const sending = useMutation({
    mutationFn: async () => {
      const saved = await save({ data: { slug, fields: salonValues, values: extra } });
      if (!saved.ok) return saved;
      return submit({ data: { slug } });
    },
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      if ("missing" in r && r.missing.length > 0) {
        const labels = r.missing.map((t) => describeMissing(t, data.fields).text);
        toast.error(`این موارد هنوز لازم است: ${labels.join("، ")}`);
        return;
      }
      toast.success("درخواست برای بررسی فرستاده شد");
      void queryClient.invalidateQueries();
    },
  });

  async function upload(field: FieldRule, files: FileList | null) {
    if (!files?.length) return;
    const chosen = Array.from(files).slice(0, field.kind === "images" ? 10 : 1);
    if (chosen.some((f) => f.size > MAX_UPLOAD_BYTES || !UPLOAD_TYPES.includes(f.type))) {
      toast.error("فقط تصویر یا PDF تا ۵ مگابایت.");
      return;
    }
    setUploading(field.key);
    try {
      const paths: string[] = [];
      for (const file of chosen) {
        const path = filePath(data.salon.id, field.key, file.name);
        const { error } = await supabase.storage
          .from("salon-private")
          .upload(path, file, { upsert: false });
        if (error) {
          console.error(error);
          {
            toast.error("بارگذاری انجام نشد.");
            return;
          }
        }
        paths.push(path);
      }
      setExtra((e) => ({
        ...e,
        [field.key]: {
          value: e[field.key]?.value ?? "",
          files:
            field.kind === "images"
              ? [...(e[field.key]?.files ?? []), ...paths].slice(0, 10)
              : paths,
        },
      }));
      toast.success("فایل بارگذاری شد؛ برای ثبت، ذخیره کنید.");
    } finally {
      setUploading(null);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        حساب من
      </Link>
      <Link
        to="/panel/$slug"
        params={{ slug }}
        className="mr-4 inline-flex text-sm font-bold text-primary"
      >
        تنظیمات و مدیریت سالن
      </Link>
      <div className="mt-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">{data.salon.name}</h1>
        <StatusBadge status={data.salon.status} />
      </div>
      {data.salon.review_note && data.salon.status !== "approved" && (
        <div role="note" className="mt-4 rounded-2xl bg-secondary p-4 text-sm leading-7">
          <p className="font-bold">پیام مدیریت SalonOS</p>
          <p className="mt-1">{data.salon.review_note}</p>
        </div>
      )}
      {!editable && (
        <p className="mt-4 text-sm leading-7 text-muted-foreground">
          {data.salon.status === "pending_review"
            ? "درخواست شما در حال بررسی است. تا پایان بررسی اطلاعات قابل تغییر نیست."
            : data.salon.status === "approved"
              ? "سالن تأیید شده و برای مشتریان نمایش داده می‌شود."
              : "سالن تعلیق شده است و برای مشتریان نمایش داده نمی‌شود."}
        </p>
      )}

      {STAGES.map((stage) => {
        const fields = data.fields.filter((f) => f.stage === stage && f.source !== "owner");
        if (fields.length === 0) return null;
        return (
          <section key={stage} className="mt-8 grid gap-3">
            <h2 className="font-bold">{STAGE_LABEL[stage]}</h2>
            {fields.map((field) => (
              <div key={field.key} className="grid gap-1 text-sm">
                <span className="font-bold">
                  {field.label}
                  {field.requiredToSubmit && <span className="text-destructive"> *</span>}
                  {data.reviews[field.key] === "accepted" && (
                    <span className="mr-2 text-xs text-emerald-700">تأییدشده</span>
                  )}
                  {data.reviews[field.key] === "rejected" && (
                    <span className="mr-2 text-xs text-destructive">نیازمند اصلاح</span>
                  )}
                </span>
                {isFileKind(field.kind) ? (
                  <>
                    <input
                      type="file"
                      className="block w-full text-sm file:ml-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-sm file:font-bold file:text-primary-foreground"
                      title="انتخاب فایل"
                      aria-label={field.label}
                      disabled={!editable || uploading !== null}
                      multiple={field.kind === "images"}
                      accept={field.kind === "file" ? "image/*,application/pdf" : "image/*"}
                      onChange={(e) => void upload(field, e.target.files)}
                    />
                    <span className="text-xs text-muted-foreground">
                      {(extra[field.key]?.files.length ?? 0) > 0
                        ? `${extra[field.key]!.files.length} فایل`
                        : "فایلی بارگذاری نشده"}
                      {uploading === field.key && " · در حال بارگذاری…"}
                    </span>
                  </>
                ) : field.kind === "long_text" || field.kind === "hours" ? (
                  <textarea
                    aria-label={field.label}
                    className={inputClass}
                    rows={3}
                    disabled={!editable}
                    value={
                      field.source === "salon"
                        ? (salonValues[field.key] ?? "")
                        : (extra[field.key]?.value ?? "")
                    }
                    placeholder={field.kind === "hours" ? "مثلاً شنبه تا پنجشنبه ۹ تا ۲۰" : ""}
                    onChange={(e) =>
                      field.source === "salon"
                        ? setSalonValues((v) => ({ ...v, [field.key]: e.target.value }))
                        : setExtra((v) => ({
                            ...v,
                            [field.key]: {
                              files: v[field.key]?.files ?? [],
                              value: e.target.value,
                            },
                          }))
                    }
                  />
                ) : (
                  <input
                    aria-label={field.label}
                    className={inputClass}
                    disabled={!editable}
                    dir={field.kind === "phone" || field.kind === "email" ? "ltr" : undefined}
                    value={
                      field.source === "salon"
                        ? (salonValues[field.key] ?? "")
                        : (extra[field.key]?.value ?? "")
                    }
                    onChange={(e) =>
                      field.source === "salon"
                        ? setSalonValues((v) => ({ ...v, [field.key]: e.target.value }))
                        : setExtra((v) => ({
                            ...v,
                            [field.key]: {
                              files: v[field.key]?.files ?? [],
                              value: e.target.value,
                            },
                          }))
                    }
                  />
                )}
                {problems[field.key] && (
                  <span role="alert" className="text-xs text-destructive">
                    {PROBLEM_LABEL[problems[field.key]!]}
                  </span>
                )}
              </div>
            ))}
          </section>
        );
      })}

      {editable && (
        <div className="mt-8 flex flex-wrap gap-2">
          <button
            className={outlineButton}
            disabled={saving.isPending || hasProblems}
            onClick={() => saving.mutate()}
          >
            ذخیره
          </button>
          <button
            className={primaryButton}
            disabled={sending.isPending || hasProblems}
            onClick={() => sending.mutate()}
          >
            ارسال برای بررسی
          </button>
        </div>
      )}
      <p className="mt-3 text-xs leading-6 text-muted-foreground">
        نام و موبایل مالک از پروفایل شما خوانده می‌شود. موارد ستاره‌دار برای ارسال درخواست لازم است.
      </p>

      <InviteManager slug={slug} />

      {data.history.length > 0 && (
        <section className="mt-10">
          <h2 className="font-bold">سابقه وضعیت</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {data.history.map((h, i) => (
              <li key={i} className="rounded-xl border p-3">
                {STATUS_LABEL[h.to]}
                {h.note && <span className="text-muted-foreground"> · {h.note}</span>}
                <span className="float-left text-xs text-muted-foreground">
                  {jalaliDateTime(h.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function InviteManager({ slug }: { slug: string }) {
  // The one way to invite a manager: the people screen's change, by mobile (invite_member_phone,
  // 0019). The database lets only the owner (or the platform admin) invite a manager.
  const invite = useServerFn(changeSalonMember);
  const [phoneInput, setPhoneInput] = useState("");
  const mutation = useMutation({
    mutationFn: (phone: string) =>
      invite({ data: { slug, change: { kind: "invitePhone", phone, role: "manager" } } }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(MEMBER_RESULT_TEXT[r.reason]);
        return;
      }
      setPhoneInput("");
      toast.success("دعوت ثبت شد. صاحب این شماره پس از ورود و تأیید همین موبایل آن را می‌پذیرد.");
    },
  });
  return (
    <section className="mt-10 rounded-2xl border bg-card p-5">
      <h2 className="font-bold">دعوت مدیر دیگر</h2>
      <p className="mt-1 text-sm text-muted-foreground">فقط مالک سالن می‌تواند مدیر دعوت کند.</p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = cleanMobile(phoneInput);
          if (!clean) {
            toast.error("شماره موبایل درست نیست؛ مثل ۰۹۱۲۳۴۵۶۷۸۹.");
            return;
          }
          mutation.mutate(clean);
        }}
      >
        <input
          className={inputClass}
          aria-label="موبایل مدیر"
          dir="ltr"
          type="text"
          inputMode="tel"
          placeholder="09123456789"
          value={phoneInput}
          onChange={(e) => setPhoneInput(e.target.value)}
        />
        <button className={primaryButton} disabled={mutation.isPending}>
          دعوت
        </button>
      </form>
    </section>
  );
}
