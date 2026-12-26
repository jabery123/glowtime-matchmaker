import { useState } from "react";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import {
  ACTION_LABEL,
  ASSIGNABLE_ROLES,
  INVITABLE_HERE,
  RESULT_TEXT,
  STATUS_LABEL,
  canChangeRole,
  canManageRole,
  isLastOwner,
  type MemberChange,
  type MemberRow,
} from "@/lib/membership-rules";
import { changeSalonMember, getSalonMembers } from "@/lib/membership.functions";
import { cleanMobile, ROLE_LABEL } from "@/lib/registration-rules";
import { cleanEmail } from "@/lib/staff-rules";

const membersQuery = (slug: string) =>
  queryOptions({
    queryKey: ["panel", "members", slug],
    queryFn: () => getSalonMembers({ data: { slug } }),
  });

export const Route = createFileRoute("/_authenticated/panel/$slug_/members")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(membersQuery(params.slug)),
  head: () => ({
    meta: [{ title: "اعضای سالن | SalonOS" }, { name: "robots", content: "noindex" }],
  }),
  component: MembersPage,
  errorComponent: MembersError,
  notFoundComponent: () => <NoAccess />,
});

type Data = NonNullable<Awaited<ReturnType<typeof getSalonMembers>>>;

const input = "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base";
const primaryButton =
  "shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40";
const quietButton = "text-sm font-bold disabled:opacity-40";

const when = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tehran",
});

function BackLink({ slug }: { slug: string }) {
  return (
    <Link
      to="/panel/$slug"
      params={{ slug }}
      className="inline-flex items-center gap-1 text-sm font-bold text-primary"
    >
      <ChevronRight className="size-4" />
      تنظیمات سالن
    </Link>
  );
}

function NoAccess() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-xl font-bold">به این صفحه دسترسی ندارید</h1>
      <p className="text-sm leading-7 text-muted-foreground">
        اعضای سالن را فقط مالک و مدیر سالن می‌بینند.
      </p>
      <Link to="/panel" className="text-sm font-bold text-primary">
        پنل مدیریت
      </Link>
    </main>
  );
}

function MembersError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">این صفحه باز نشد</h1>
      <button
        onClick={() => {
          void router.invalidate();
          reset();
        }}
        className="mt-6 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground"
      >
        تلاش دوباره
      </button>
    </main>
  );
}

function useMemberChange(slug: string) {
  const queryClient = useQueryClient();
  const save = useServerFn(changeSalonMember);
  return useMutation({
    mutationFn: (change: MemberChange) => save({ data: { slug, change } }),
    onSuccess: (result) => {
      if (result.ok) toast.success("انجام شد");
      else toast.error(RESULT_TEXT[result.reason]);
    },
    onError: () => toast.error(RESULT_TEXT.failed),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["panel", "members", slug] }),
        queryClient.invalidateQueries({ queryKey: ["panel", "staff", slug] }),
      ]),
  });
}

function InviteForm({ slug, data }: { slug: string; data: Data }) {
  const change = useMemberChange(slug);
  const roles = INVITABLE_HERE.filter((r) => canManageRole(data.myRole, data.isAdmin, r));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<(typeof INVITABLE_HERE)[number]>(roles[0] ?? "receptionist");
  const [error, setError] = useState<string | null>(null);
  if (roles.length === 0) return null;
  return (
    <form
      className="mt-4 grid gap-3 rounded-2xl border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        // A mobile invites the account that signs in with it; an email, the older way.
        const phone = cleanMobile(email);
        const address = phone ? null : cleanEmail(email);
        if (!phone && !address) {
          setError("شماره موبایل یا ایمیل درست نیست.");
          return;
        }
        setError(null);
        change.mutate(
          phone
            ? { kind: "invitePhone", phone, role }
            : { kind: "invite", email: address ?? "", role },
          { onSuccess: (r) => r.ok && setEmail("") },
        );
      }}
    >
      <h2 className="font-bold">دعوت عضو تازه</h2>
      <p className="text-sm leading-7 text-muted-foreground">
        دعوت در حسابی نمایش داده می‌شود که با این شماره موبایل (یا ایمیل) وارد می‌شود و فقط صاحب
        همان حساب می‌تواند آن را بپذیرد. متخصص را از صفحه «متخصصان و دسترسی‌ها» دعوت کنید.
      </p>
      <label htmlFor="invite-email" className="text-sm font-bold">
        موبایل یا ایمیل
      </label>
      <input
        id="invite-email"
        type="text"
        inputMode="email"
        placeholder="09123456789"
        dir="ltr"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className={input}
      />
      <label htmlFor="invite-role" className="text-sm font-bold">
        نقش
      </label>
      <select
        id="invite-role"
        value={role}
        onChange={(e) => setRole(e.target.value as (typeof INVITABLE_HERE)[number])}
        className={input}
      >
        {roles.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <button type="submit" disabled={change.isPending} className={primaryButton}>
          فرستادن دعوت
        </button>
      </div>
    </form>
  );
}

function MemberCard({ slug, data, member }: { slug: string; data: Data; member: MemberRow }) {
  const change = useMemberChange(slug);
  const [confirming, setConfirming] = useState(false);
  const manage = canManageRole(data.myRole, data.isAdmin, member.role) || member.isMe;
  const lastOwner = isLastOwner(data.members, member.id);
  const live = member.status === "active" || member.status === "invited";
  return (
    <li className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-bold">
            {member.fullName || member.specialistName || member.email}
            {member.isMe && " (شما)"}
          </p>
          <p dir="ltr" className="truncate text-right text-sm text-muted-foreground">
            {member.email}
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <span className="rounded-full bg-secondary px-2 py-1 font-bold">
            {ROLE_LABEL[member.role]}
          </span>
          <span className="rounded-full border px-2 py-1">{STATUS_LABEL[member.status]}</span>
        </div>
      </div>

      {live && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {member.status === "active" && canChangeRole(data.myRole, data.isAdmin, member.role) && (
            <label className="flex items-center gap-2 text-sm">
              <span>نقش</span>
              <select
                aria-label={`نقش ${member.fullName || member.email}`}
                value={member.role}
                disabled={change.isPending}
                onChange={(e) =>
                  change.mutate({
                    kind: "setRole",
                    memberId: member.id,
                    role: e.target.value as (typeof ASSIGNABLE_ROLES)[number],
                  })
                }
                className="rounded-xl border bg-background px-2 py-1"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r} disabled={lastOwner && r !== "owner"}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {member.status === "invited" && canManageRole(data.myRole, data.isAdmin, member.role) && (
            <button
              type="button"
              disabled={change.isPending}
              onClick={() => change.mutate({ kind: "cancel", memberId: member.id })}
              className={`${quietButton} text-destructive`}
            >
              لغو دعوت
            </button>
          )}
          {member.status === "active" &&
            manage &&
            !lastOwner &&
            (confirming ? (
              <span className="flex items-center gap-3 text-sm">
                <span>{member.isMe ? "از این سالن خارج می‌شوید؟" : "دسترسی این عضو قطع شود؟"}</span>
                <button
                  type="button"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ kind: "remove", memberId: member.id, note: "" })}
                  className={`${quietButton} text-destructive`}
                >
                  بله
                </button>
                <button type="button" onClick={() => setConfirming(false)} className={quietButton}>
                  نه
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className={`${quietButton} text-destructive`}
              >
                {member.isMe ? "خروج از سالن" : "لغو عضویت و قطع دسترسی"}
              </button>
            ))}
          {member.status === "active" && lastOwner && (
            <p className="text-xs text-muted-foreground">
              تنها مالک فعال سالن است؛ برای کنار رفتن، ابتدا عضو دیگری را مالک کنید.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function MembersPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(membersQuery(slug));
  if (!data) return <NoAccess />;
  const live = data.members.filter((m) => m.status === "active" || m.status === "invited");
  const past = data.members.filter((m) => m.status !== "active" && m.status !== "invited");
  return (
    <main dir="rtl" className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <BackLink slug={slug} />
      <h1 className="mt-4 text-2xl font-extrabold">اعضای سالن</h1>
      <p className="mt-1 truncate text-muted-foreground">{data.salon.name}</p>

      <InviteForm slug={slug} data={data} />

      <h2 className="mt-8 font-bold">اعضا و دعوت‌ها</h2>
      <ul className="mt-3 grid gap-3">
        {live.map((m) => (
          <MemberCard key={`${m.id}-${m.role}-${m.status}`} slug={slug} data={data} member={m} />
        ))}
      </ul>

      {past.length > 0 && (
        <>
          <h2 className="mt-8 font-bold">دعوت‌ها و عضویت‌های پایان‌یافته</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {past.map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 rounded-xl border p-3">
                <span dir="ltr">{m.email}</span>
                <span className="text-muted-foreground">
                  {ROLE_LABEL[m.role]} · {STATUS_LABEL[m.status]}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-8 font-bold">تاریخچه تغییرات</h2>
      {data.history.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">هنوز تغییری ثبت نشده است.</p>
      ) : (
        <ul className="mt-3 grid gap-2 text-sm">
          {data.history.map((h) => (
            <li key={h.id} className="rounded-xl border p-3 leading-7">
              <span className="font-bold">{h.target || "—"}</span> {ACTION_LABEL[h.action]}
              {h.action === "role_changed" && h.oldRole && h.newRole && (
                <>
                  {" "}
                  ({ROLE_LABEL[h.oldRole as keyof typeof ROLE_LABEL] ?? h.oldRole} ←{" "}
                  {ROLE_LABEL[h.newRole as keyof typeof ROLE_LABEL] ?? h.newRole})
                </>
              )}
              <span className="block text-xs text-muted-foreground">
                {h.actor ? `به دست ${h.actor} · ` : ""}
                {when.format(new Date(h.at))}
                {h.note && ` · ${h.note}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
