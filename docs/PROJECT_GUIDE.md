# SalonOS (Glowtime Matchmaker) — Project Guide

> راهنمای کامل پروژه برای هر توسعه‌دهنده یا مدل هوش مصنوعی که کار را ادامه می‌دهد.
> پیش از هر تغییر، این فایل، `AGENTS.md` و `roadmap.md` را بخوانید.

Read this file, `AGENTS.md` (binding rules) and `roadmap.md` (open tasks) before changing anything.
Keep all three current: when a feature, table or rule changes, update this guide in the same change.

## 1. What the product is

A smart appointment platform for beauty salons in Iran.

- Many salons, each with lines (hair, nails, ...), services and specialists.
- Each specialist sets their own duration, cleanup time and price for each service.
- A customer picks one or more services, optionally a specialist for each, and gets a short list
  of the best visits ("smart booking"): soonest, cheapest, shortest, plus other days and times.
- Some services of one customer may run at the same time with two specialists
  (e.g. nail repair during a haircut). Each salon decides whether and where this is allowed.
- Owner: Atila Jabery (non-technical, Persian speaker). The UI is Persian, right-to-left,
  Jalali (Shamsi) dates, prices in Toman.
- Deferred until just before market launch, on purpose: SMS and online payment.
- Origin: the owner's Python prototype "SalonOS 4.0". It was reviewed and rebuilt from scratch here;
  none of its code is in this repository.

## 2. Technology

| Layer | Choice |
| --- | --- |
| Language | TypeScript, strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`) |
| Framework | TanStack Start v1 (React 19, TanStack Router file routes, server functions), Vite |
| Data fetching | TanStack Query (`ensureQueryData` in loaders, `useSuspenseQuery` in components) |
| Styling | Tailwind CSS v4 with semantic tokens in `src/styles.css`; shadcn/ui components in `src/components/ui`; Vazirmatn font |
| Validation | zod 4 (in every server function's `inputValidator`) |
| Database | PostgreSQL on Lovable Cloud (Supabase-compatible), row-level security on every table |
| Sign-in | Google and "Sign in with Lovable" (social only, no passwords) |
| Tests | Vitest (`bunx vitest run`) |
| Hosting | Lovable (Cloudflare Workers runtime: no Node-only APIs in server code) |
| Package manager | bun |

Commands: `bun install`, `bun run dev`, `bunx vitest run`, `bun run lint`.

## 3. Folder map

```text
AGENTS.md                      binding project rules (read first)
roadmap.md                     open and finished tasks
docs/PROJECT_GUIDE.md          this file
drizzle/migrations/            database migrations, in order (managed by Lovable; do not edit by hand)
src/
  routes/                      one file per page (file-based routing)
    __root.tsx                 app shell: <html lang="fa" dir="rtl">, fonts, 404 and error pages
    index.tsx                  /            list of salons
    salon.$slug.tsx            /salon/:slug customer booking page
    auth.tsx                   /auth        sign-in for salon managers
    _authenticated/route.tsx   guard: everything below needs a signed-in user
    _authenticated/panel.index.tsx   /panel        salons the user manages
    _authenticated/panel.$slug.tsx   /panel/:slug  salon settings
    _authenticated/panel.$slug_.bookings.tsx   /panel/:slug/bookings?day=  a day's visits and status changes
   _authenticated/panel.$slug_.prices.tsx   /panel/:slug/prices  each specialist's duration, cleanup and price per service
    _authenticated/panel.$slug_.catalog.tsx  /panel/:slug/catalog lines, services, specialists and which services each one offers
  components/booking/BookingFlow.tsx   the customer booking flow (services -> time -> suggestions -> confirm)
  components/ui/               shadcn/ui primitives
  lib/
    scheduling/engine.ts       the scheduling engine: pure functions, no I/O
    booking.functions.ts       public server functions (catalog, suggestions, create booking)
    booking.server.ts          server-only data loading for booking
    panel.functions.ts         signed-in server functions for the salon panel
    panel.server.ts            server-only data access for the panel (runs as the signed-in user)
    booking-status.ts          visit life cycle: which status may follow which (tested)
    offer-rules.ts             limits for duration, cleanup and price (tested)
    catalog-rules.ts           zones and name rule for lines, services and specialists (tested)
    format.ts                  Persian digits, Toman, clock times, Jalali dates, phone normalising
  integrations/supabase/       generated database client and types (do not edit)
  test/                        Vitest tests (engine rules live in scheduling-engine.test.ts)
```

Layering rule: `routes` and `components` call `*.functions.ts`; those validate input and call
`*.server.ts`; those load rows and call the pure engine. Components never import `*.server.ts`.

## 4. Database

All tables are in schema `public`, with row-level security enabled.

| Table | Purpose |
| --- | --- |
| `salons` | name, slug, city, address, `slot_step_min`, `parallel_enabled`, `show_durations` |
| `lines` | service groups of a salon (hair, nails, ...) |
| `services` | a service; `zone` (`hair`, `face`, `hands`, `feet`, `body`) and `allows_parallel` |
| `specialists` | a specialist; `allows_parallel` |
| `specialist_services` | which specialist offers which service: `duration_min`, `cleanup_min`, `price` |
| `work_hours` | weekly working windows per specialist (`weekday` 0 = Sunday, minutes from midnight) |
| `time_off` | specialist absences |
| `bookings` | one customer visit: salon, day, name, phone, tracking code |
| `booking_items` | one service inside a visit: specialist, start, end, busy end, price |
| `salon_members` | who manages a salon, matched on the signed-in user's verified email |

Key database objects:

- Exclusion constraint on `booking_items` (specialist + day + time range): the final guard
  against double-booking a specialist.
- `get_busy_intervals(p_salon, p_from, p_to)`: public, returns only occupied intervals,
  never names or phone numbers.
- `create_booking(...)`: the only way a booking is written; callable by the server role only.
- `is_salon_manager(_salon)`: true when the signed-in user's email is a manager of that salon.
  Managers may update only `parallel_enabled`, `show_durations` and `allows_parallel` of their own salon,
  and may read `bookings` and `booking_items` of their own salon.
- Catalog management: managers may insert `lines`, `services`, `specialists`, `specialist_services`
  of their own salon and update names, zone, sort and `is_active`. Nothing is deleted: rows are
  switched off (`is_active = false`). The public sees only active rows; managers also see inactive ones.
  Trigger `check_same_salon` keeps a service's line and an offer's specialist and service in the same salon.
  `loadCatalog` (customer side) drops services of inactive lines and offers of inactive specialists or services.
  Public reads of `work_hours` are limited to active specialists in active salons; inactive schedules are hidden.
- `set_booking_status(p_booking, p_status)`: the only way a manager changes a visit's status.
  `completed`, `cancelled` and `no_show` are final; `cancelled` and `no_show` set `booking_items.is_active = false`,
  which frees the specialist's time. Allowed transitions live in `src/lib/booking-status.ts`.

Time model: a salon-local `day` (date) plus minutes from midnight. No timestamps for appointments.
"Now" is computed for Tehran (UTC+3:30, no daylight saving).

Demo data: salon "سالن زیبایی نگار" (slug `negar`, Tabriz) with 4 lines, 10 services, 5 specialists.

## 5. Scheduling engine (`src/lib/scheduling/engine.ts`)

Pure TypeScript, no I/O. Public API:

- `findPlans(data, wanted, options)`: all distinct workable visits over the given days.
- `suggest(plans, limit = 6)`: a short, varied list tagged `soonest`, `cheapest`, `shortest`.
- `validatePlan(data, day, chosen, notBefore)`: re-checks a chosen visit on the server just before
  booking and returns authoritative prices.
- `canOverlap(a, b)`: whether two services of one customer may run together.

Rules:

1. A specialist does one thing at a time; their cleanup time after a service is also blocked.
2. A service must fit inside the specialist's working window and start on the salon's time grid
   (`slot_step_min`, 15 minutes in the demo).
3. Two services of the same customer overlap only when **all** of these hold: the salon has
   `parallel_enabled`, both services have `allows_parallel`, they are on different zones,
   and neither specialist is excluded (`allows_parallel = false`). Otherwise they run one after another.
4. A visit may contain at most 30 minutes of idle waiting for the customer (`DEFAULT_MAX_WAITING`).
5. Nothing may start earlier than now + 30 minutes; bookings open 14 days ahead.

Search: for each day, starting anchors move forward in 30-minute steps. At each anchor every
ordering of the wanted services (up to 24 orderings) is placed greedily, once preferring the
earliest finish and once preferring the lowest price. Duplicates are removed by signature.

Ranking: soonest = earliest day, then earliest end, then price; cheapest = lowest total;
shortest = smallest span. The list is then filled with other days and parts of the day
(morning / afternoon / evening) so the customer sees real variety.

A salon may hide service durations (`show_durations = false`). `toPublicSuggestions` removes item ends, aggregate end and the shortest tag; cleanup occupancy and waiting never leave the server. The customer sees the visit start and the server-computed parallel indicator.

## 6. Coding standards

- Follow `AGENTS.md`; it wins over this guide where they differ.
- Business rules go in the engine with a test in `src/test/`; one test per rule.
- Server functions: `createServerFn` in `src/lib/<name>.functions.ts`, input validated with zod,
  plain data returned. Anything touching the signed-in user uses the `requireSupabaseAuth` middleware.
- Access control is enforced in the database (row-level security), not only in the UI.
- Colours and fonts are semantic tokens in `src/styles.css`; no hard-coded colour classes.
- All user-facing text is Persian; code, comments, commit messages and docs are English.
- Schema changes are new migrations; never edit an applied one.
- No secrets in the repository.

## 7. Status

Done and verified: scheduling engine with tests; customer booking page; per-salon choices for
simultaneous services and visible durations applied to booking; manager sign-in (`/auth`) and the
salon settings screen (confirmed by the owner in the published app).

Written and typechecked, not yet clicked through by a signed-in manager (the agent cannot sign in
with the owner's Google account): the daily visits screen (`/panel/:slug/bookings`), the price and
duration editor (`/panel/:slug/prices`; limits in `src/lib/offer-rules.ts`, repeated as a database
CHECK) and the catalog screen (`/panel/:slug/catalog`).

Publishing note: changes in an isolated draft affect only that draft. Acceptance applies recorded migrations to the app, but never transfers draft rows and never publishes. Draft commits do not sync to GitHub until acceptance or an explicitly requested PR action.

Sign-in note: Google / Lovable sign-in can fail silently for visitors behind some proxies or blocked
IP ranges (seen from Iran); it is a network issue, not an app bug.

Next: follow `roadmap.md` top to bottom (it is phased by dependency).


## 8. Hark integration — isolated draft, 2026-12-17

Source: PR #2, `hark/specialist-self-service` at `0a52e1ebd3e87a570d6e0880aeb1144d802f4086`, based on `fix/public-duration-leak` at `c23dfc3`. No PR was merged. Existing migrations 0000–0006 were not edited.

Both the draft and production were queried before migration: neither had `stations`, `work_days` or the specialist membership columns. The original proposal remains an archival proposal, not migration 0006. Its necessary changes were applied ONLY to the isolated draft as:
- `0007_specialist_self_service_integration`: specialist membership and four permissions, stations, station links, date hours, same-salon triggers and transactional schedule/service RPCs.
- `0008_specialist_service_optional_arguments`: nullable-default optional RPC arguments so the generated client can omit a new/existing line or station without fake schema types.

The migration tool regenerated `types.ts`. Hark's temporary `staff-db.ts` was not imported; all calls use `SupabaseClient<Database>`. Generated routing was updated by the watcher, not manually.

Public weekly and date hours remain limited to active specialists in active salons. Private time-off reasons and inactive offers are read only by the manager or linked specialist, not every specialist in the salon. Inactive own schedules and salons have staff read paths. Specialist writes require the corresponding permission and own specialist; same-salon triggers also reject forged foreign IDs. Existing bookings are never rewritten by staff saves. Stations are configuration only: capacity is NOT enforced by the engine.

New modules: `staff.server.ts`, `staff.functions.ts`, `staff-rules.ts`, `staff-changes.ts`, `schedule-rules.ts`, `public-plan.ts`, `components/panel/ScheduleParts.tsx`; pages `/panel/:slug/staff` and `/panel/:slug/specialist/:specialistId` (services / hours / time off). Existing catalog and prices pages were identical to Hark and retained. Impossible date validation and overlapping absence minute counting received focused fixes and tests.

Validation at this checkpoint: platform typecheck passed; 65/65 Vitest tests passed; `bun run build` exited 0 (client and server bundles, including staff, specialist, catalog and prices). Actual browser checks, live API RLS tests, historical-booking snapshot comparison and the standalone SQL checker have NOT run. No real manager login was attempted. Original Hark checker must not be run blindly: it reapplies the archived proposal after all migrations and would duplicate 0007. Production remained read-only.

`db/seed.sql` contains invented integration examples, not real customer data; its three example accounts use `DraftOnly-Example-2026!` and the emails manager-integration@example.com, specialist-integration@example.com and outsider-integration@example.com. It was applied transactionally only to the draft, without deleting existing draft bookings. These are disposable test logins, never production credentials.

### Future registration dependencies (assessment only)

Supabase Auth accounts and salon-scoped memberships already separate identity from access. An account alone grants no salon membership or booking visibility. The current social sign-in supports new identities; creating a salon owner without manual membership still needs a protected atomic salon-and-owner creation operation. Do not grant unrestricted salon/member INSERT to all authenticated users.

Before implementing registration: choose stable user-ID binding and verified-email linking for legacy memberships; define owner vs manager permissions; add a separate pending/approved/suspended publication state (not the login role or `is_active`), owner read-own access for pending salons and an approval authority; decide customer booking ownership and a verified claim/backfill path for existing guest bookings. No customer approval by salon managers is needed for creating an identity. No registration form, profile, invitation flow or progress dashboard was added. These decisions and their implementation remain for the separately assigned task.

## 9. Supabase staging (Hark, 2026-12-19)

- Staging project `salonos-staging` (ref `hafrlbsrjbusxciaidjb`, eu-central-1) in org "Reservations salonon Org".
  Separate from production; the Lovable project is untouched. Keys and the DB password are not in the repo.
- Restored from the production backup of 2026-12-18: `public` and `drizzle` schemas only (no Auth or
  Storage rows; real e-mails and customer data replaced by test values).
- Migration path on main: 0000-0008 are main's (applied in production). The Hark/ChatGPT chain's
  unapplied 0007-0012 are ported as 0009-0014 (0009 keeps main's narrower work-hours policies);
  the chain's own 0006 is superseded by main's 0007/0008. 0015-0017 fix gaps that only real Supabase
  shows: default privileges give anon/authenticated EXECUTE and table-level ALL, so `REVOKE ... FROM PUBLIC`
  and column-level `GRANT UPDATE (...)` restricted nothing (0015, 0016); the private bucket had no size/type
  limit (0017).
- Real integration checks: `scripts/staging/supabase-staging.test.mjs` (needs STAGING_URL,
  STAGING_ANON_KEY, STAGING_SERVICE_KEY; refuses production URLs).
