import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSalons } from "@/lib/booking.functions";
import { KIND_LABEL, SECTION_HINT, SECTION_KINDS, type SectionKind } from "@/lib/site-sections";
import {
  addHomeSection,
  getDraftHome,
  orderHomeSections,
  publishHomepage,
  removeHomeSection,
  restoreHomepageVersion,
  saveFeaturedSalons,
  saveHomeSection,
} from "@/lib/site-content.functions";
import type { HomeSection, HomeSectionChanges, SiteResult } from "@/lib/site-content.server";

export const Route = createFileRoute("/_authenticated/admin/homepage")({
  head: () => ({
    meta: [
      { title: "مدیریت صفحه اصلی | مدیریت مرکزی SalonOS" },
      { name: "description", content: "چیدمان، متن و سالن‌های منتخب صفحه اصلی SalonOS." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHomepage,
});

const RESULT_ERROR: Record<Extract<SiteResult, { ok: false }>["reason"], string> = {
  forbidden: "این کار فقط برای مدیر مرکزی مجاز است.",
  invalid: "اطلاعات وارد‌شده معتبر نیست.",
  failed: "ذخیره نشد. دوباره تلاش کنید.",
};

function AdminHomepage() {
  const queryClient = useQueryClient();
  const { data, isPending, isError } = useQuery({
    queryKey: ["admin", "homepage"],
    queryFn: () => getDraftHome(),
  });
  const salons = useQuery({ queryKey: ["salons", "all"], queryFn: () => getSalons() });

  const add = useServerFn(addHomeSection);
  const save = useServerFn(saveHomeSection);
  const remove = useServerFn(removeHomeSection);
  const order = useServerFn(orderHomeSections);
  const featured = useServerFn(saveFeaturedSalons);
  const publish = useServerFn(publishHomepage);
  const restore = useServerFn(restoreHomepageVersion);

  const [editing, setEditing] = useState<string | null>(null);
  const [newKind, setNewKind] = useState<SectionKind>("rich_text");
  const [picked, setPicked] = useState<Record<string, "featured" | "vip">>({});
  const [note, setNote] = useState("");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "homepage"] });
    void queryClient.invalidateQueries({ queryKey: ["home", "published"] });
  };
  const after = (result: SiteResult) => {
    if (!result.ok) {
      toast.error(RESULT_ERROR[result.reason] ?? RESULT_ERROR["failed"]);
      return;
    }
    toast.success("ذخیره شد.");
    setEditing(null);
    refresh();
  };

  const creating = useMutation({ mutationFn: add, onSuccess: after });
  const saving = useMutation({ mutationFn: save, onSuccess: after });
  const removing = useMutation({ mutationFn: remove, onSuccess: after });
  const ordering = useMutation({ mutationFn: order, onSuccess: after });
  const featuring = useMutation({ mutationFn: featured, onSuccess: after });
  const publishing = useMutation({
    mutationFn: publish,
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(RESULT_ERROR[result.reason] ?? RESULT_ERROR["failed"]);
        return;
      }
      toast.success("نسخه تأییدشده منتشر شد.");
      setNote("");
      refresh();
    },
  });
  const restoring = useMutation({
    mutationFn: restore,
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(RESULT_ERROR[result.reason] ?? RESULT_ERROR["failed"]);
        return;
      }
      toast.success("نسخه قبلی در پیش‌نویس بازگردانی شد. برای انتشار، دوباره منتشر کنید.");
      refresh();
    },
  });

  if (isError) return <Message text="بارگذاری نشد. صفحه را دوباره باز کنید." />;
  if (isPending) return <Message text="در حال بارگذاری…" />;
  if (data == null) return <Message text="این بخش فقط برای مدیر مرکزی SalonOS است." />;

  const sections = data.sections;
  const move = (index: number, direction: -1 | 1) => {
    const next = [...sections];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const current = next[index];
    const adjacent = next[target];
    if (!current || !adjacent) return;
    next[index] = adjacent;
    next[target] = current;
    ordering.mutate({ data: { ids: next.map((section) => section.id) } });
  };

  const toggleFeatured = (salonId: string) => {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[salonId]) delete next[salonId];
      else next[salonId] = "featured";
      return next;
    });
  };

  const currentTier = (salonId: string) =>
    picked[salonId] ?? data.featured.find((row) => row.salon_id === salonId)?.tier;

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-10">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ChevronRight className="size-4" />
        مدیریت مرکزی
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold">مدیریت صفحه اصلی</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        هر تغییر اول در پیش‌نویس ذخیره می‌شود و تا وقتی «انتشار» را نزنید، بازدیدکننده‌ها نسخه
        منتشرشده را می‌بینند.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Link
          to="/"
          search={{ preview: "draft" }}
          className="rounded-full border px-4 py-2 text-xs font-bold"
        >
          پیش‌نمایش پیش‌نویس
        </Link>
        <Button
          type="button"
          className="rounded-full"
          disabled={publishing.isPending}
          onClick={() => publishing.mutate({ data: { note: note.trim() || null } })}
        >
          {publishing.isPending && <Loader2 className="size-4 animate-spin" />}
          انتشار نسخه تأییدشده
        </Button>
        <Input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="یادداشت این انتشار (اختیاری)"
          className="h-9 w-56"
        />
      </div>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold">بخش‌های صفحه</h2>
        <ul className="mt-3 space-y-2">
          {sections.map((section, index) => (
            <li key={section.id} className="rounded-2xl border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate font-bold">
                  {section.title || KIND_LABEL[section.kind]}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                  {KIND_LABEL[section.kind]}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  className="size-8 p-0"
                  disabled={index === 0 || ordering.isPending}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="size-8 p-0"
                  disabled={index === sections.length - 1 || ordering.isPending}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 rounded-full px-3 text-xs"
                  onClick={() =>
                    saving.mutate({
                      data: { id: section.id, changes: { enabled: !section.enabled } },
                    })
                  }
                >
                  {section.enabled ? "فعال" : "غیرفعال"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 rounded-full px-3 text-xs"
                  onClick={() => setEditing(editing === section.id ? null : section.id)}
                >
                  ویرایش
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 rounded-full px-3 text-xs text-destructive"
                  onClick={() => {
                    if (confirm("این بخش از پیش‌نویس حذف شود؟")) {
                      removing.mutate({ data: { id: section.id } });
                    }
                  }}
                >
                  حذف
                </Button>
              </div>
              {editing === section.id && (
                <SectionForm
                  section={section}
                  pending={saving.isPending}
                  onSave={(changes) => saving.mutate({ data: { id: section.id, changes } })}
                />
              )}
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed p-3">
          <Label htmlFor="new-kind" className="text-xs">
            بخش جدید
          </Label>
          <select
            id="new-kind"
            value={newKind}
            onChange={(event) => setNewKind(event.target.value as SectionKind)}
            className="rounded-xl border bg-background px-3 py-2 text-sm"
          >
            {SECTION_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABEL[kind]}
              </option>
            ))}
          </select>
          <Button
            type="button"
            className="rounded-full"
            disabled={creating.isPending}
            onClick={() => creating.mutate({ data: { kind: newKind } })}
          >
            افزودن بخش
          </Button>
          <p className="w-full text-[11px] text-muted-foreground">{SECTION_HINT[newKind]}</p>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-extrabold">سالن‌های منتخب و VIP</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          فقط سالن‌هایی که اینجا انتخاب می‌کنید در صفحه اصلی دیده می‌شوند.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(salons.data ?? []).map((salon: { id: string; name: string }) => (
            <button
              key={salon.id}
              type="button"
              onClick={() => toggleFeatured(salon.id)}
              className={
                currentTier(salon.id)
                  ? "rounded-full border border-primary bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
                  : "rounded-full border px-3 py-1.5 text-xs"
              }
            >
              {salon.name}
              {currentTier(salon.id) === "vip" ? " · VIP" : ""}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            className="rounded-full"
            disabled={featuring.isPending}
            onClick={() =>
              featuring.mutate({
                data: {
                  rows: Object.entries(picked).map(([salonId, tier]) => ({
                    salon_id: salonId,
                    tier,
                  })),
                },
              })
            }
          >
            ذخیره سالن‌های منتخب
          </Button>
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            disabled={featuring.isPending}
            onClick={() =>
              featuring.mutate({
                data: {
                  rows: Object.entries(picked).map(([salonId, tier]) => ({
                    salon_id: salonId,
                    tier: tier === "vip" ? "featured" : "vip",
                  })),
                },
              })
            }
          >
            ذخیره با سطح VIP
          </Button>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-extrabold">نسخه‌ها</h2>
        <ul className="mt-3 space-y-2">
          {data.versions.map((version) => (
            <li
              key={version.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm"
            >
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                {version.status === "published"
                  ? "منتشرشده"
                  : version.status === "draft"
                    ? "پیش‌نویس"
                    : "بایگانی"}
              </span>
              <span className="min-w-0 flex-1 truncate">{version.note ?? "بدون یادداشت"}</span>
              <span className="text-[11px] text-muted-foreground" dir="ltr">
                {(version.published_at ?? version.created_at).slice(0, 16).replace("T", " ")}
              </span>
              {version.status !== "draft" && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 rounded-full px-3 text-xs"
                  disabled={restoring.isPending}
                  onClick={() => restoring.mutate({ data: { versionId: version.id } })}
                >
                  بازگردانی به پیش‌نویس
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

type Changes = HomeSectionChanges;

function SectionForm({
  section,
  pending,
  onSave,
}: {
  section: HomeSection;
  pending: boolean;
  onSave: (changes: Changes) => void;
}) {
  const [title, setTitle] = useState(section.title ?? "");
  const [subtitle, setSubtitle] = useState(section.subtitle ?? "");
  const [body, setBody] = useState(section.body ?? "");
  const [imageUrl, setImageUrl] = useState(section.image_url ?? "");
  const [ctaLabel, setCtaLabel] = useState(section.cta_label ?? "");
  const [ctaHref, setCtaHref] = useState(section.cta_href ?? "");
  const listKey = section.kind === "activation" ? "steps" : "items";
  const [list, setList] = useState(
    (section.data[listKey] ?? []).map((row) => row.title + " | " + (row.note ?? "")).join("\n"),
  );

  const saveList = () =>
    list
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 8)
      .map((line) => {
        const [rawTitle = "", ...noteParts] = line.split("|");
        const title = rawTitle.trim();
        const note = noteParts.join("|").trim();
        return { title, ...(note ? { note } : {}) };
      });

  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      <Field label="عنوان" value={title} onChange={setTitle} />
      <Field label="زیرعنوان" value={subtitle} onChange={setSubtitle} />
      <Field label="متن" value={body} onChange={setBody} />
      <Field label="آدرس تصویر (اختیاری)" value={imageUrl} onChange={setImageUrl} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="برچسب دکمه" value={ctaLabel} onChange={setCtaLabel} />
        <Field label="لینک دکمه" value={ctaHref} onChange={setCtaHref} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">
          {listKey === "steps" ? "مراحل" : "موارد"} — هر خط: عنوان | توضیح
        </Label>
        <textarea
          value={list}
          onChange={(event) => setList(event.target.value)}
          rows={5}
          className="w-full rounded-xl border bg-background p-3 text-sm"
        />
      </div>
      <Button
        type="button"
        className="rounded-full"
        disabled={pending}
        onClick={() =>
          onSave({
            title,
            subtitle,
            body,
            image_url: imageUrl,
            cta_label: ctaLabel,
            cta_href: ctaHref,
            data: { ...section.data, [listKey]: saveList() },
          })
        }
      >
        {pending && <Loader2 className="size-4 animate-spin" />}
        ذخیره در پیش‌نویس
      </Button>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function Message({ text }: { text: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-5 text-center text-sm">
      {text}
    </main>
  );
}
