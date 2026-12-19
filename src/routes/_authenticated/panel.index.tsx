import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  ProfileForm,
  RESULT_ERROR,
  StatusBadge,
  outlineButton,
  primaryButton,
} from "@/components/account/AccountParts";
import { ChangePasswordForm } from "@/components/account/ChangePasswordForm";
import { supabase } from "@/integrations/supabase/client";
import { jalaliLong, toman } from "@/lib/format";
import { asStatus, bookingProfileGaps, ROLE_LABEL } from "@/lib/registration-rules";
import {
  answerInvitation,
  getMyAccount,
  getMyBookings,
  updateMyProfile,
} from "@/lib/registration.functions";
import { getMyStaffSalons } from "@/lib/staff.functions";

const mySalonsQuery = queryOptions({
  queryKey: ["panel", "salons"],
  queryFn: () => getMyStaffSalons(),
});
const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: () => getMyAccount(),
});
const myBookingsQuery = queryOptions({
  queryKey: ["account", "bookings"],
  queryFn: () => getMyBookings(),
});

export const Route = createFileRoute("/_authenticated/panel/")({
  // The account first: it links old email-only memberships to this user before salons are listed.
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(accountQuery);
    await Promise.all([
      context.queryClient.ensureQueryData(mySalonsQuery),
      context.queryClient.ensureQueryData(myBookingsQuery),
    ]);
  },
  head: () => ({
    meta: [
      { title: "حساب من | SalonOS" },
      { name: "description", content: "حساب کاربری، سالن‌ها و نوبت‌های شما در SalonOS." },
      { property: "og:title", content: "حساب من | SalonOS" },
      { property: "og:description", content: "حساب کاربری، سالن‌ها و نوبت‌های شما در SalonOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PanelHome,
  errorComponent: PanelError,
  notFoundComponent: () => <p className="p-8 text-center">این صفحه پیدا نشد.</p>,
});

function PanelError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-xl font-bold">پنل باز نشد</h1>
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

const linkPrimary =
  "inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground";
const linkOutline =
  "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary";

function PanelHome() {
  const { data: salons } = useSuspenseQuery(mySalonsQuery);
  const { data: account } = useSuspenseQuery(accountQuery);
  const { data: bookings } = useSuspenseQuery(myBookingsQuery);
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const saveProfile = useServerFn(updateMyProfile);
  const answer = useServerFn(answerInvitation);

  const profileSave = useMutation({
    mutationFn: (value: { fullName: string; phone: string }) => saveProfile({ data: value }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      toast.success("پروفایل ذخیره شد");
      void queryClient.invalidateQueries({ queryKey: ["account"] });
    },
  });
  const invitation = useMutation({
    mutationFn: (v: { memberId: string; accept: boolean }) => answer({ data: v }),
    onSuccess: (r, v) => {
      if (!r.ok) {
        toast.error(RESULT_ERROR[r.reason]);
        return;
      }
      toast.success(v.accept ? "دعوت پذیرفته شد" : "دعوت رد شد");
      void queryClient.invalidateQueries();
    },
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  const gaps = bookingProfileGaps(account.profile, account.requireVerifiedPhone);

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-wide text-primary">SalonOS</p>
          <h1 className="mt-2 text-2xl font-extrabold">
            {account.profile?.fullName ? account.profile.fullName : "حساب من"}
          </h1>
          <p dir="ltr" className="mt-1 truncate text-right text-sm text-muted-foreground">
            {user.email}
          </p>
        </div>
        <button
          onClick={() => void signOut()}
          className="inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold"
        >
          <LogOut className="size-4" />
          خروج
        </button>
      </div>

      {account.ready && gaps.length > 0 && (
        <section className="mt-8 rounded-2xl border bg-card p-5">
          <h2 className="font-bold">تکمیل پروفایل</h2>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">
            برای رزرو نوبت و کار با سالن، نام و شماره موبایل خودتان لازم است.
          </p>
          <div className="mt-4">
            <ProfileForm
              initial={account.profile ?? { fullName: "", phone: null }}
              saving={profileSave.isPending}
              onSave={(v) => profileSave.mutate(v)}
            />
          </div>
        </section>
      )}

      {account.invitations.length > 0 && (
        <section className="mt-8 grid gap-3">
          <h2 className="font-bold">دعوت‌ها</h2>
          {account.invitations.map((inv) => (
            <div key={inv.id} className="rounded-2xl border bg-card p-5">
              <p className="font-bold">
                {inv.salonName} از شما دعوت کرده است: {ROLE_LABEL[inv.role]}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{inv.city}</p>
              <div className="mt-4 flex gap-2">
                <button
                  className={primaryButton}
                  disabled={invitation.isPending}
                  onClick={() => invitation.mutate({ memberId: inv.id, accept: true })}
                >
                  پذیرفتن
                </button>
                <button
                  className={outlineButton}
                  disabled={invitation.isPending}
                  onClick={() => invitation.mutate({ memberId: inv.id, accept: false })}
                >
                  رد
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {account.ready && (
        <div className="mt-8 flex flex-wrap gap-2">
          <Link to="/panel/register" className={linkPrimary}>
            <Plus className="size-4" />
            ثبت سالن جدید
          </Link>
          {account.isAdmin && (
            <Link to="/admin" className={linkOutline}>
              <ShieldCheck className="size-4" />
              مدیریت مرکزی
            </Link>
          )}
        </div>
      )}

      <h2 className="mt-10 font-bold">سالن‌های من</h2>
      {salons.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-secondary p-6">
          <p className="font-bold">هنوز در سالنی عضو نیستید</p>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            اگر صاحب سالن هستید، سالن خود را ثبت کنید. اگر متخصص هستید، سالن باید شما را دعوت کند.
          </p>
        </div>
      ) : (
        <ul className="mt-3 grid gap-3">
          {salons.map((salon) => {
            const status = asStatus(salon.salonStatus);
            return (
              <li key={`${salon.slug}-${salon.role}`}>
                <div className="rounded-2xl border bg-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-lg font-bold">{salon.name}</p>
                    <StatusBadge status={status} />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{salon.city}</p>
                  {salon.role === "specialist" && salon.specialistId ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link
                        to="/panel/$slug/specialist/$specialistId"
                        params={{ slug: salon.slug, specialistId: salon.specialistId }}
                        className={linkPrimary}
                      >
                        <CalendarClock className="size-4" />
                        خدمات و برنامه من
                      </Link>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {status !== "approved" && (
                        <Link
                          to="/panel/$slug/onboarding"
                          params={{ slug: salon.slug }}
                          className={linkPrimary}
                        >
                          <ClipboardCheck className="size-4" />
                          تکمیل ثبت‌نام سالن
                        </Link>
                      )}
                      {status === "approved" && (
                        <Link
                          to="/panel/$slug/bookings"
                          params={{ slug: salon.slug }}
                          className={linkPrimary}
                        >
                          <CalendarDays className="size-4" />
                          نوبت‌های سالن
                        </Link>
                      )}
                      <Link to="/panel/$slug" params={{ slug: salon.slug }} className={linkOutline}>
                        <Settings className="size-4" />
                        تنظیمات سالن
                      </Link>
                      <Link
                        to="/panel/$slug/catalog"
                        params={{ slug: salon.slug }}
                        className={linkOutline}
                      >
                        <Users className="size-4" />
                        خدمات و متخصصان
                      </Link>
                      <Link
                        to="/panel/$slug/prices"
                        params={{ slug: salon.slug }}
                        className={linkOutline}
                      >
                        <Banknote className="size-4" />
                        قیمت و مدت خدمات
                      </Link>
                      <Link
                        to="/panel/$slug/staff"
                        params={{ slug: salon.slug }}
                        className={linkOutline}
                      >
                        <UserCog className="size-4" />
                        متخصصان و دسترسی‌ها
                      </Link>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-10 rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">نوبت‌های من</h2>
          <Link to="/bookings" className={linkOutline}>
            <CalendarDays className="size-4" />
            همه نوبت‌ها
          </Link>
        </div>
        {bookings.filter((b) => !b.isPast && b.status === "confirmed").length > 0 ? (
          <ul className="mt-3 grid gap-2">
            {bookings
              .filter((b) => !b.isPast && b.status === "confirmed")
              .slice(-3)
              .map((b) => (
                <li key={b.code} className="text-sm">
                  <span className="font-bold">{b.salon.name}</span> · {jalaliLong(b.day)} ·{" "}
                  {toman(b.total)}
                </li>
              ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">نوبت آینده‌ای ندارید.</p>
        )}
      </section>

      {user.email && <ChangePasswordForm email={user.email} />}
    </main>
  );
}
