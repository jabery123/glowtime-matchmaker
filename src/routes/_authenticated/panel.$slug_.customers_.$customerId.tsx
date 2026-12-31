import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CrmBackLink, CrmUnavailable } from "@/components/panel/CrmNotice";
import { isBookingStatus, STATUS_LABEL } from "@/lib/booking-status";
import {
  addSalonCustomerNote,
  editSalonCustomerNote,
  getSalonCustomer,
  removeSalonCustomerNote,
} from "@/lib/crm.functions";
import { NOTE_MAX } from "@/lib/crm-rules";
import { isFeatureEnabled } from "@/lib/features";
import { clock, faDigits, jalaliDateTime, jalaliLongWithYear, toman } from "@/lib/format";

const customerQuery = (slug: string, customerId: string) =>
  queryOptions({
    queryKey: ["crm", "customer", slug, customerId],
    queryFn: () => getSalonCustomer({ data: { slug, customerId } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/customers_/$customerId")({
  head: () => ({
    meta: [{ title: "پرونده مشتری | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: CustomerPage,
});

const FALLBACK = "ذخیره انجام نشد. دوباره تلاش کنید.";
const NOTE_FAILURE: Record<string, string> = {
  forbidden: "اجازه این کار را ندارید.",
  invalid: "متن یادداشت معتبر نیست.",
  not_found: "یادداشت پیدا نشد.",
  failed: FALLBACK,
};

function CustomerPage() {
  const { slug, customerId } = Route.useParams();
  const enabled = isFeatureEnabled("crm");
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({ ...customerQuery(slug, customerId), enabled });
  const add = useServerFn(addSalonCustomerNote);
  const edit = useServerFn(editSalonCustomerNote);
  const remove = useServerFn(removeSalonCustomerNote);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["crm", "customer", slug, customerId] });
  const done = async (r: { ok: boolean; reason?: string }, ok: string) => {
    if (r.ok) {
      toast.success(ok);
      await refresh();
      return;
    }
    toast.error(NOTE_FAILURE[r.reason ?? "failed"] ?? FALLBACK);
  };
  const addNote = useMutation({
    mutationFn: () => add({ data: { slug, customerId, body: draft } }),
    onSuccess: async (r) => {
      if (r.ok) setDraft("");
      await done(r, "یادداشت ثبت شد");
    },
  });
  const saveNote = useMutation({
    mutationFn: (n: { id: string; body: string }) => edit({ data: { noteId: n.id, body: n.body } }),
    onSuccess: async (r) => {
      if (r.ok) setEditing(null);
      await done(r, "یادداشت ویرایش شد");
    },
  });
  const deleteNote = useMutation({
    mutationFn: (noteId: string) => remove({ data: { noteId } }),
    onSuccess: (r) => done(r, "یادداشت حذف شد"),
  });

  if (!enabled) return <CrmUnavailable slug={slug} disabled />;
  if (isPending) return <main className="mx-auto max-w-2xl px-5 py-10">در حال بارگذاری…</main>;
  if (!data) return <CrmUnavailable slug={slug} disabled={false} />;
  const { customer, visits, notes } = data;

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <CrmBackLink slug={slug} />
      <h1 className="mt-4 text-2xl font-extrabold">{customer.name || "بدون نام"}</h1>
      <p className="mt-1 text-muted-foreground" dir="ltr">
        {faDigits(customer.phone)}
      </p>

      <section className="mt-8">
        <h2 className="text-lg font-bold">سوابق مراجعه در این سالن</h2>
        {visits.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">نوبتی ثبت نشده است.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {visits.map((v) => (
              <li key={v.bookingId} className="rounded-2xl border bg-card p-4">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-bold">
                    {jalaliLongWithYear(v.day)}
                    {v.start !== null && ` · ${clock(v.start)}`}
                  </span>
                  <span className="text-muted-foreground">
                    {isBookingStatus(v.status) ? STATUS_LABEL[v.status] : v.status}
                  </span>
                </div>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {v.items.map((i, n) => (
                    <li key={n}>
                      {i.service} · {i.specialist} · {clock(i.start)}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm font-bold">مبلغ رزرو: {toman(v.total)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold">یادداشت‌های خصوصی سالن</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          فقط پذیرش و مدیران همین سالن این یادداشت‌ها را می‌بینند؛ مشتری آن‌ها را نمی‌بیند.
        </p>
        <Textarea
          className="mt-3"
          value={draft}
          maxLength={NOTE_MAX}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="یادداشت تازه"
          aria-label="یادداشت تازه"
        />
        <Button
          className="mt-2"
          disabled={!draft.trim() || addNote.isPending}
          onClick={() => addNote.mutate()}
        >
          ثبت یادداشت
        </Button>
        <ul className="mt-4 space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-2xl border bg-card p-4 text-sm">
              {editing?.id === n.id ? (
                <>
                  <Textarea
                    value={editing.body}
                    maxLength={NOTE_MAX}
                    onChange={(e) => setEditing({ id: n.id, body: e.target.value })}
                    aria-label="ویرایش یادداشت"
                  />
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      disabled={!editing.body.trim() || saveNote.isPending}
                      onClick={() => saveNote.mutate(editing)}
                    >
                      ذخیره
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
                      انصراف
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="whitespace-pre-wrap leading-7">{n.body}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{jalaliDateTime(n.createdAt)}</span>
                    <span className="flex gap-2">
                      {(n.mine || data.canManageNotes) && (
                        <button
                          type="button"
                          className="font-bold text-primary"
                          onClick={() => setEditing({ id: n.id, body: n.body })}
                        >
                          ویرایش
                        </button>
                      )}
                      {(n.mine || data.canManageNotes) && (
                        <button
                          type="button"
                          className="font-bold text-destructive"
                          disabled={deleteNote.isPending}
                          onClick={() => deleteNote.mutate(n.id)}
                        >
                          حذف
                        </button>
                      )}
                    </span>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
