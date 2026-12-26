import { useState } from "react";
import {
  createFileRoute,
  Link,
  redirect,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Banknote,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  LogOut,
  Plus,
  Settings,
  Smartphone,
  Store,
  UserCog,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  ProfileForm,
  RESULT_ERROR,
  StatusBadge,
  inputClass,
  outlineButton,
  primaryButton,
} from "@/components/account/AccountParts";
import { ChangePasswordForm } from "@/components/account/ChangePasswordForm";
import { RoleChip, RoleIcon } from "@/components/shell/RoleMark";
import { supabase } from "@/integrations/supabase/client";
import { jalaliLong, toman } from "@/lib/format";
import { addMyLoginMobile } from "@/lib/account.functions";
import { asStatus, bookingProfileGaps, cleanMobile, ROLE_LABEL } from "@/lib/registration-rules";
import {
  answerInvitation,
  getMyAccount,
  getMyBookings,
  updateMyProfile,
} from "@/lib/registration.functions";
import { getMyStaffSalons } from "@/lib/staff.functions";
import { buildWorkspaces, landingWorkspace, workspaceHome, type Workspace } from "@/lib/workspaces";
import { cn } from "@/lib/utils";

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
  // ?landing=1 comes from the sign-in page: someone with exactly one work place goes straight there.
  validateSearch: (search: Record<string, unknown>): { landing?: 1 } =>
    search["landing"] === 1 || search["landing"] === "1" ? { landing: 1 } : {},
  loaderDeps: ({ search }) => ({ landing: search.landing === 1 }),
  // The account first: it links old email-only memberships to this user before salons are listed.
  loader: async ({ context, deps }) => {
    const account = await context.queryClient.ensureQueryData(accountQuery);
    const [salons] = await Promise.all([
      context.queryClient.ensureQueryData(mySalonsQuery),
      context.queryClient.ensureQueryData(myBookingsQuery),
    ]);
    if (deps.landing) {
      const target = landingWorkspace(
        buildWorkspaces(salons, account.isAdmin),
        account.invitations.length,
      );
      if (target && target.kind !== "customer")
        throw redirect({ ...workspaceHome(target), replace: true });
    }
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
  "inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-bold hover:border-primary";

function PanelHome() {
  const { data: salons } = useSuspenseQuery(mySalonsQuery);
  const { data: account } = useSuspenseQuery(accountQuery);
  const { data: bookings } = useSuspenseQuery(myBookingsQuery);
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
  const workspaces = buildWorkspaces(salons, account.isAdmin).filter((w) => w.kind !== "customer");
  const upcoming = bookings.filter((b) => !b.isPast && b.status === "confirmed");
  const loginPhone = account.login.phone;
  const shownPhone = loginPhone ?? account.profile?.phone ?? null;

  return (
    <main className="min-h-screen bg-orchid-soft pb-16">
      <section className="bg-orchid-glow px-5 pb-16 pt-8 text-white">
        <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <p className="text-sm text-white/75">خوش آمدید</p>
            <h1 className="mt-1 truncate text-2xl font-extrabold">
              {account.profile?.fullName || "حساب من"}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              {shownPhone && (
                <span dir="ltr" className="rounded-full bg-white/15 px-3 py-1 font-bold">
                  {shownPhone}
                </span>
              )}
              {shownPhone && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold",
                    account.profile?.phoneVerified
                      ? "bg-emerald-400/25 text-emerald-50"
                      : "bg-white/10 text-white/85",
                  )}
                >
                  {account.profile?.phoneVerified ? (
                    <CheckCircle2 className="size-3.5" />
                  ) : (
                    <CircleAlert className="size-3.5" />
                  )}
                  {account.profile?.phoneVerified ? "موبایل تأییدشده" : "موبایل تأییدنشده"}
                </span>
              )}
              {account.login.email && (
                <span dir="ltr" className="truncate text-white/75">
                  {account.login.email}
                </span>
              )}
            </div>
          </div>
          <button
            onClick={() => void signOut()}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold hover:bg-white/25"
          >
            <LogOut className="size-4" />
            خروج
          </button>
        </div>
      </section>

      <div className="mx-auto -mt-10 grid max-w-3xl gap-6 px-4">
        {gaps.length > 0 && (
          <section className="card-elevated rounded-3xl p-5">
            <Steps current={gaps.includes("name") ? 1 : 2} />
            <h2 className="mt-4 text-lg font-extrabold">پروفایل را کامل کنید</h2>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">
              نام و موبایل برای رزرو نوبت و کار با سالن لازم است؛ فقط یک‌بار.
            </p>
            <div className="mt-4">
              <ProfileForm
                initial={{
                  fullName: account.profile?.fullName ?? "",
                  phone: loginPhone ?? account.profile?.phone ?? null,
                }}
                phoneLocked={loginPhone !== null}
                saving={profileSave.isPending}
                onSave={(v) => profileSave.mutate(v)}
                submitLabel="ذخیره و ادامه"
              />
            </div>
          </section>
        )}

        {account.invitations.length > 0 && (
          <section className="grid gap-3">
            <h2 className="font-extrabold">دعوت‌های تازه</h2>
            {account.invitations.map((inv) => (
              <div key={inv.id} className="card-elevated rounded-3xl p-5">
                <div className="flex items-center gap-3">
                  <RoleIcon kind={inv.role === "owner" ? "owner" : inv.role} />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{inv.salonName}</p>
                    <p className="text-sm text-muted-foreground">
                      دعوت به‌عنوان {ROLE_LABEL[inv.role]}
                      {inv.city ? ` · ${inv.city}` : ""}
                    </p>
                  </div>
                </div>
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

        <section className="card-elevated rounded-3xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <RoleIcon kind="customer" />
              <div>
                <h2 className="font-extrabold">نوبت‌های من</h2>
                <p className="text-sm text-muted-foreground">
                  {upcoming.length > 0
                    ? `${upcoming.length.toLocaleString("fa-IR")} نوبت پیش رو`
                    : "نوبت آینده‌ای ندارید"}
                </p>
              </div>
            </div>
            <Link to="/bookings" className={linkOutline}>
              همه
              <ArrowLeft className="size-4" />
            </Link>
          </div>
          {upcoming.length > 0 && (
            <ul className="mt-4 grid gap-2">
              {upcoming.slice(0, 3).map((b) => (
                <li
                  key={b.code}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/70 px-4 py-3 text-sm"
                >
                  <span className="min-w-0 truncate font-bold">{b.salon.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {jalaliLong(b.day)} · {toman(b.total)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/" className={cn(linkPrimary, "mt-4")}>
            <CalendarDays className="size-4" />
            رزرو نوبت تازه
          </Link>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-extrabold">محیط‌های کاری</h2>
            <Link to="/panel/register" className={linkOutline}>
              <Plus className="size-4" />
              ثبت سالن
            </Link>
          </div>
          {workspaces.length === 0 ? (
            <div className="card-elevated mt-3 rounded-3xl p-5">
              <div className="flex items-center gap-3">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-secondary">
                  <Store className="size-5 text-primary" />
                </span>
                <p className="font-bold">هنوز در سالنی کار نمی‌کنید</p>
              </div>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                صاحب سالن هستید؟ سالن خود را ثبت کنید؛ پس از بررسی مدیر پلتفرم برای رزرو عمومی منتشر
                می‌شود. متخصص یا منشی هستید؟ سالن با همین شماره موبایل شما را دعوت می‌کند.
              </p>
            </div>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {workspaces.map((w) => (
                <WorkspaceCard key={w.key} workspace={w} />
              ))}
            </ul>
          )}
        </section>

        <AccountSecurity
          loginPhone={loginPhone}
          email={account.login.email}
          onMobileAdded={() => void queryClient.invalidateQueries({ queryKey: ["account"] })}
        />
      </div>
    </main>
  );
}

function Steps({ current }: { current: 1 | 2 }) {
  const steps = ["نام", "موبایل", "شروع"];
  return (
    <ol className="flex items-center gap-2 text-xs font-bold" aria-label="مراحل تکمیل پروفایل">
      {steps.map((label, i) => (
        <li key={label} className="flex flex-1 items-center gap-2">
          <span
            className={cn(
              "inline-flex size-6 shrink-0 items-center justify-center rounded-full",
              i + 1 <= current
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-muted-foreground",
            )}
          >
            {(i + 1).toLocaleString("fa-IR")}
          </span>
          <span className={i + 1 <= current ? "" : "text-muted-foreground"}>{label}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

function WorkspaceCard({ workspace: w }: { workspace: Workspace }) {
  if (w.kind === "customer" || w.kind === "admin") {
    return (
      <li className="card-elevated rounded-3xl p-5">
        <Link {...workspaceHome(w)} className="flex items-center gap-3">
          <RoleIcon kind={w.kind} />
          <span className="grid flex-1 gap-1">
            <span className="font-extrabold">مدیریت پلتفرم</span>
            <RoleChip kind={w.kind} />
          </span>
          <ArrowLeft className="size-5 text-muted-foreground" />
        </Link>
      </li>
    );
  }
  const status = asStatus(w.salon.status);
  const manages = w.kind === "owner" || w.kind === "manager";
  return (
    <li className="card-elevated grid gap-4 rounded-3xl p-5">
      <Link {...workspaceHome(w)} className="flex items-center gap-3">
        <RoleIcon kind={w.kind} />
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="truncate font-extrabold">{w.salon.name}</span>
          <span className="flex flex-wrap items-center gap-2">
            <RoleChip kind={w.kind} />
            {w.salon.city && <span className="text-xs text-muted-foreground">{w.salon.city}</span>}
          </span>
        </span>
        <ArrowLeft className="size-5 shrink-0 text-muted-foreground" />
      </Link>
      {manages && (
        <div className="grid gap-3">
          <span className="w-fit">
            <StatusBadge status={status} />
          </span>
          <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
            <QuickLink to="/panel/$slug" slug={w.salon.slug} icon={Settings} label="تنظیمات" />
            <QuickLink to="/panel/$slug/catalog" slug={w.salon.slug} icon={Users} label="خدمات" />
            <QuickLink
              to="/panel/$slug/prices"
              slug={w.salon.slug}
              icon={Banknote}
              label="قیمت‌ها"
            />
            <QuickLink to="/panel/$slug/staff" slug={w.salon.slug} icon={UserCog} label="متخصصان" />
          </div>
        </div>
      )}
    </li>
  );
}

function QuickLink({
  to,
  slug,
  icon: Icon,
  label,
}: {
  to: "/panel/$slug" | "/panel/$slug/catalog" | "/panel/$slug/prices" | "/panel/$slug/staff";
  slug: string;
  icon: typeof Settings;
  label: string;
}) {
  return (
    <Link
      to={to}
      params={{ slug }}
      className="grid justify-items-center gap-1 rounded-2xl bg-secondary/70 px-1 py-2 hover:bg-secondary"
    >
      <Icon className="size-4 text-primary" />
      {label}
    </Link>
  );
}

/** Sign-in methods: add a mobile to an older account, and change the password. */
function AccountSecurity({
  loginPhone,
  email,
  onMobileAdded,
}: {
  loginPhone: string | null;
  email: string | null;
  onMobileAdded: () => void;
}) {
  const addMobile = useServerFn(addMyLoginMobile);
  const [mobile, setMobile] = useState("");
  const add = useMutation({
    mutationFn: (phone: string) => addMobile({ data: { phone } }),
    onSuccess: (r) => {
      if (r.ok) {
        toast.success("موبایل به حساب اضافه شد؛ از این پس با آن هم وارد شوید.");
        setMobile("");
        onMobileAdded();
        return;
      }
      toast.error(
        r.reason === "taken"
          ? "این شماره برای ورود به حساب دیگری ثبت شده است."
          : r.reason === "invalid"
            ? "شماره ورود این حساب از قبل ثبت شده است."
            : "انجام نشد. دوباره تلاش کنید.",
      );
    },
  });
  return (
    <section className="card-elevated rounded-3xl p-5">
      <h2 className="font-extrabold">ورود و امنیت</h2>
      {!loginPhone && (
        <form
          className="mt-4 grid gap-3 rounded-2xl bg-secondary/60 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = cleanMobile(mobile);
            if (!clean) {
              toast.error("شماره موبایل باید مثل ۰۹۱۲۳۴۵۶۷۸۹ باشد.");
              return;
            }
            add.mutate(clean);
          }}
        >
          <p className="flex items-center gap-2 text-sm font-bold">
            <Smartphone className="size-4 text-primary" />
            ورود با موبایل را به این حساب اضافه کنید
          </p>
          <p className="text-xs leading-6 text-muted-foreground">
            حساب شما با ایمیل یا گوگل ساخته شده است. با افزودن موبایل، از این پس با موبایل و همین
            رمز هم وارد می‌شوید. هر شماره فقط به یک حساب وصل می‌شود.
          </p>
          <input
            aria-label="موبایل برای ورود"
            className={inputClass}
            dir="ltr"
            inputMode="tel"
            placeholder="09123456789"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
          />
          <button
            type="submit"
            disabled={add.isPending}
            className={cn(primaryButton, "justify-self-start")}
          >
            {add.isPending ? "در حال ثبت…" : "افزودن موبایل"}
          </button>
        </form>
      )}
      {(loginPhone || email) && (
        <ChangePasswordForm email={email} phone={loginPhone} className="mt-4 bg-secondary/40" />
      )}
    </section>
  );
}
