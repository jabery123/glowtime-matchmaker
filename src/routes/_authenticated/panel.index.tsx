import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Banknote,
  CalendarClock,
  CalendarDays,
  LogOut,
  Settings,
  UserCog,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getMyStaffSalons } from "@/lib/staff.functions";

const mySalonsQuery = queryOptions({
  queryKey: ["panel", "salons"],
  queryFn: () => getMyStaffSalons(),
});

export const Route = createFileRoute("/_authenticated/panel/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(mySalonsQuery),
  head: () => ({
    meta: [
      { title: "پنل مدیریت سالن | SalonOS" },
      { name: "description", content: "مدیریت سالن در SalonOS." },
      { property: "og:title", content: "پنل مدیریت سالن | SalonOS" },
      { property: "og:description", content: "مدیریت سالن در SalonOS." },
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

function PanelHome() {
  const { data: salons } = useSuspenseQuery(mySalonsQuery);
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-wide text-primary">SalonOS</p>
          <h1 className="mt-2 text-2xl font-extrabold">پنل مدیریت سالن</h1>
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

      {salons.length === 0 ? (
        <div className="mt-10 rounded-2xl bg-secondary p-6">
          <p className="font-bold">سالنی برای این ایمیل ثبت نشده است</p>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            اگر مدیر سالن هستید، با ایمیلی وارد شوید که برای سالن شما ثبت شده است.
          </p>
        </div>
      ) : (
        <ul className="mt-10 grid gap-3">
          {salons.map((salon) => (
            <li key={`${salon.slug}-${salon.role}`}>
              <div className="rounded-2xl border bg-card p-5">
                <p className="truncate text-lg font-bold">{salon.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">{salon.city}</p>
                {salon.role === "specialist" && salon.specialistId ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/panel/$slug/specialist/$specialistId"
                      params={{ slug: salon.slug, specialistId: salon.specialistId }}
                      className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                    >
                      <CalendarClock className="size-4" />
                      خدمات و برنامه من
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/panel/$slug/bookings"
                      params={{ slug: salon.slug }}
                      className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                    >
                      <CalendarDays className="size-4" />
                      نوبت‌های سالن
                    </Link>
                    <Link
                      to="/panel/$slug"
                      params={{ slug: salon.slug }}
                      className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary"
                    >
                      <Settings className="size-4" />
                      تنظیمات سالن
                    </Link>
                    <Link
                      to="/panel/$slug/catalog"
                      params={{ slug: salon.slug }}
                      className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary"
                    >
                      <Users className="size-4" />
                      خدمات و متخصصان
                    </Link>
                    <Link
                      to="/panel/$slug/prices"
                      params={{ slug: salon.slug }}
                      className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary"
                    >
                      <Banknote className="size-4" />
                      قیمت و مدت خدمات
                    </Link>
                    <Link
                      to="/panel/$slug/staff"
                      params={{ slug: salon.slug }}
                      className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold hover:border-primary"
                    >
                      <UserCog className="size-4" />
                      متخصصان و دسترسی‌ها
                    </Link>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
