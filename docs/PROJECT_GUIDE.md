# SalonOS (Glowtime Matchmaker) — Project Guide

> راهنمای کامل پروژه برای هر توسعه‌دهنده یا مدل هوش مصنوعی که کار را ادامه می‌دهد.
> پیش از هر تغییر، `docs/PROJECT_MASTER_PLAN.md`، `AGENTS.md`، این راهنما و `docs/ai-work-log.md` را بخوانید.

Read `docs/PROJECT_MASTER_PLAN.md` (current status and priorities), `AGENTS.md`, this guide and `docs/ai-work-log.md` before changing anything.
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
| Database | Supabase PostgreSQL; Staging and Production are separate projects, row-level security on every exposed table |
| Sign-in | Mobile + password; phone verification/OTP is not mandatory until the real SMS provider is connected. Legacy email/Google paths remain to be retired safely; no role may be blocked for an unverified number. |
| Tests | Vitest (`bunx vitest run`) |
| Hosting | Self-hosted Node.js through TanStack Start + Nitro on the Arvan VPS (Docker Compose behind Nginx) |
| Package manager | bun |

Commands: `bun install`, `bun run dev`, `bunx vitest run`, `bun run lint`.

## 3. Folder map

```text
AGENTS.md                      binding project rules (read first)
roadmap.md                     open and finished tasks
docs/PROJECT_GUIDE.md          this file
drizzle/migrations/            versioned PostgreSQL migrations, in order; review and test before applying
src/
  routes/                      one file per page (file-based routing)
    __root.tsx                 app shell: <html lang="fa" dir="rtl">, fonts, 404 and error pages
    index.tsx                  /            list of salons
    salon.$slug.tsx            /salon/:slug customer booking page
    auth.tsx                   /auth        sign-in for salon managers
    auth_.forgot.tsx           /auth/forgot legacy email password-reset route (deprecated; remove during mobile-only auth migration)
    auth_.reset.tsx            /auth/reset legacy email reset callback (deprecated; replace with mobile verification/recovery)
    _authenticated/route.tsx   guard: everything below needs a signed-in user
    _authenticated/panel.index.tsx   /panel        salons the user manages
    _authenticated/panel.$slug.tsx   /panel/:slug  salon settings
    _authenticated/panel.$slug_.bookings.tsx   /panel/:slug/bookings?day=  a day's visits and status changes
   _authenticated/panel.$slug_.prices.tsx   /panel/:slug/prices  each specialist's duration, cleanup and price per service
    _authenticated/panel.$slug_.catalog.tsx  /panel/:slug/catalog lines, services, specialists and which services each one offers
    _authenticated/panel.$slug_.staff.tsx    /panel/:slug/staff   (manager) legacy email-based specialist access (deprecated; target is mobile invitation) + permissions, stations
    _authenticated/panel.$slug_.members.tsx  /panel/:slug/members (owner / manager) members, invitations, roles, removal, history
    _authenticated/panel.$slug_.specialist.$specialistId.tsx  /panel/:slug/specialist/:id?tab=&month=
                                   one specialist's services, weekly + monthly hours, time off (manager or that specialist)
  components/panel/ScheduleParts.tsx   WindowsEditor (hours of one day) and MonthCalendar (Jalali month grid)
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
    schedule-rules.ts          working windows, per-date hours, time off, Jalali month grid (tested)
    staff-rules.ts             who may change what for a specialist; legacy email rule (deprecated; replace with verified mobile/user identity)
    staff-changes.ts           shapes of staff/workspace changes and their result (types only)
    staff.functions.ts         signed-in server functions for staff access and the specialist workspace
    staff.server.ts            server-only data access for them (runs as the signed-in user)
    staff-db.ts                TEMPORARY types for schema proposal 0006 until types.ts is regenerated
    format.ts                  Persian digits, Toman, clock times, Jalali dates, phone normalising
  integrations/supabase/       generated database client and types (do not edit)
  test/                        Vitest tests (engine rules live in scheduling-engine.test.ts; public response privacy in public-plan.test.ts)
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
| `salon_members` | legacy membership lookup by verified email; target is stable user_id linked to verified mobile |

In `drizzle/migrations/0006_specialist_self_service.sql` (moved from docs/schema-proposals; not applied yet; it is versioned in GitHub and applied to Staging after review and explicit approval; `docs/schema-proposals/check-0006.mjs` replays 0000-0006 on an in-memory
PostgreSQL and checks the access rules):

| Table / column | Purpose |
| --- | --- |
| `salon_members.role = 'specialist'` + `specialist_id` | a specialist's own sign-in, linked to one `specialists` row |
| `salon_members.can_edit_services / can_define_services / can_edit_schedule / can_edit_time_off` | what the manager lets that specialist change (own rows only) |
| `stations` | chairs, beds, rooms; optional `line_id` |
| `specialist_services.station_id` | the station an offer needs (optional) |
| `work_days` | working windows for one date; when a date has rows they replace the weekly `work_hours`; no overlaps (exclusion constraint) |

Access functions (security definer): `specialist_can(salon, specialist, what)`, `can_manage_specialist(...)`
(manager or permitted own specialist), `can_define_in_salon(salon)`, `is_salon_staff(salon)`.
Managers may add, change and remove only `role = 'specialist'` members.
Reading `salon_members`: a manager reads the members of their own salon; a specialist reads only their own
login row (policy "Specialists can read their own login", which `listMySalons` and `salonAccess` rely on);
anon reads nothing.

Same-salon triggers: `specialist_id` in `work_hours`, `work_days`, `time_off` and `salon_members` must belong
to the row's salon; a station must belong to the row's salon and, when tied to a line, to the service's line.

Transactional functions (SECURITY INVOKER, so RLS applies; each re-checks the permission and runs as one
transaction): `replace_weekday_hours`, `set_day_hours` (empty windows = back to weekly hours),
`define_specialist_service` (optional new line + service + link). The app never deletes and re-inserts
hours with separate requests. Time off is added with one multi-row insert and deleted per row.
Offers, services, lines and stations are only switched off, never deleted.

Stations are only defined and linked to services. The engine does NOT yet stop two visits from using one
station at the same time.

Key database objects:

- Exclusion constraint on `booking_items` (specialist + day + time range): the final guard
  against double-booking a specialist.
- `get_busy_intervals(p_salon, p_from, p_to)`: public, returns only occupied intervals,
  never names or phone numbers.
- `create_booking(...)`: the only way a booking is written; callable by the server role only.
- Legacy implementation note: `is_salon_manager(_salon)` historically matched a signed-in user's email; target authorization must use stable user identity and salon membership, not email.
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

### Registration, membership and approval (migration 0007, not applied yet)

`drizzle/migrations/0007_registration_and_salon_approval.sql` (needs 0006, now also in `drizzle/migrations/`).
Checked by `docs/schema-proposals/check-0007.mjs` on PGlite (plain PostgreSQL with stand-ins for
Supabase auth and storage; not a real Supabase test).

Three separate ideas: account = `auth.users`; membership = `salon_members` (role owner / manager /
receptionist / specialist, `status` invited / active / declined / removed, `user_id`); approval =
`salons.status` (draft, pending_review, needs_completion, approved, rejected, suspended).

| Table | Purpose |
| --- | --- |
| `profiles` | every account's own name and mobile; `phone_verified_at` set only by the server |
| `platform_admins` | central admins; added only from the SQL editor, never by sign-up |
| `platform_settings` | switches, e.g. `booking_requires_verified_phone`, `max_salons_per_owner` |
| `salon_registration_fields` | which registration field is needed to submit / to approve, per stage (rules in data) |
| `salon_registration_values` | extra values and private file paths per salon, with an admin review state |
| `salon_status_history` | every status change with who made it |
| `admin_audit_log` | every admin decision or edit |

Legacy linking rule: membership used `user_id` once linked and verified email while unlinked; this email fallback is deprecated and must be replaced by verified mobile-based account migration.
(`member_is_me`); existing rows were linked from `auth.users` and `claim_my_memberships()` links the rest on
sign-in. New member rows start as invitations. Public reads of salons and their catalog require
`is_active and status = 'approved'` (`salon_is_public`), and a trigger refuses bookings for any other salon.
All state changes go through SECURITY DEFINER functions that check the caller: `register_salon`,
`save_salon_registration`, `submit_salon_for_review`, `review_salon` (admin), `admin_update_salon` (admin),
`invite_member`, `respond_to_invitation`, `admin_salon_counts` (admin). Private files: bucket
`salon-private`, path `<salon id>/...`, managers of that salon and admins only.

0008 (`0008_registration_review_rules.sql`) corrects 0007: in the test setup only the salon name is required;
`salon_field_reviews` holds one review per field of any source and approval needs every filled
needs-review field accepted; `salon_missing_fields` returns tokens `key`, `key:unverified`,
`key:not_reviewed`, `key:rejected`; switch `salon_owner_requires_verified_phone`. Checked by `check-0008.mjs`.

0009 (`0009_customer_bookings.sql`): account bookings go through `create_customer_booking` (server only;
profile name and mobile; linked in one transaction), customers read their own through `my_bookings()` and
cancel through `cancel_my_booking` before `salons.customer_cancel_min_before`. Guest bookings stay on
`create_booking`, never linked. Checked by `check-0009.mjs`.

0010 (`0010_salon_operating_schedule.sql`): salon opening hours (`salon_hours`, switch
`salons.operating_hours_enabled`) and holidays (`salon_closures`). The engine clips specialist hours to open
time (`scheduling/open-hours.ts`); the database refuses new booking items outside it and specialist hours
outside the salon's hours. Manager screen `/panel/$slug/hours`. Checked by `check-0010.mjs`.

0011 (`0011_membership_lifecycle.sql`): membership lifecycle. Status `cancelled`; one live row
(invited / active) per legacy email, user and specialist per salon, so people can be invited again; history. Replace email invite identity with verified mobile.
in `salon_member_events` (trigger on `salon_members`, read by the salon's owner / managers and admins,
written by nobody else); guard trigger keeps the last active owner (or, in a salon without an owner,
the last manager). Signed-in users no longer write `salon_members` directly: `invite_member` (manager,
receptionist, specialist + permissions), `respond_to_invitation`, `cancel_invitation`, `set_member_role`
(owner only; owner / manager / receptionist), `set_member_permissions`, `remove_member` (also leaving),
`salon_member_list`, `salon_member_history`, `my_salon_role`. Server: `src/lib/membership.server.ts`,
rules `src/lib/membership-rules.ts`; the staff page uses the same functions. Checked by `check-0011.mjs`.

0012 (`0012_registration_field_management.sql`): platform admins manage `salon_registration_fields` only
through `admin_registration_fields`, `admin_create_registration_field`, `admin_update_registration_field`
and `admin_reorder_registration_fields` (reason 3..500 characters checked in each, audited as `field.*`).
Key / kind / source immutable; `name` stays active and required; owner and file fields private; at most 60
active fields (also on re-activation). Extra values checked by kind, phones normalised and matched with
`^\+?[0-9]{5,20}$` (also the salon phone column). Rule changes never change a salon's status.
`salon_public_details(uuid)` (values of fields needing review only once accepted). Screen `/admin/fields`; rules `src/lib/registration-fields.ts`; checked by
`check-0012.mjs`.

Screens: `/bookings` (customer's own bookings), `/auth` (legacy email/Google implementation; deprecated), `/auth/forgot` and `/auth/reset` (legacy email recovery; deprecated), `/panel` (profile, invitations, my salons with status, my
bookings, change password), `/panel/register`, `/panel/$slug/onboarding`, `/panel/$slug/bookings`, `/panel/$slug/walk-in` (front-desk walk-in/phone booking; owner, manager, receptionist or platform admin), `/admin`, `/admin/fields`, `/admin/salons/$salonId`. Server code:
`src/lib/registration.server.ts` (user's own client, zod-checked rows until `types.ts` is regenerated).

## 5. Scheduling engine (`src/lib/scheduling/engine.ts`)

Pure TypeScript, no I/O. Public API:

- `findPlans(data, wanted, options)`: all distinct workable visits over the given days.
- `suggest(plans, limit = 6)`: a short, varied list tagged `soonest`, `cheapest`, `shortest`.
- `validatePlan(data, day, chosen, notBefore)`: re-checks a chosen visit on the server just before
  booking and returns authoritative prices.
- `canOverlap(a, b)`: whether two services of one customer may run together.

Rules:

1. A specialist does one thing at a time; their cleanup time after a service is also blocked.
2. **Current integration behavior:** start precision is one minute. The legacy `slot_step_min` value does not reject a valid whole-minute start. Each offer blocks its specialist for `duration + cleanup`.
3. Two services of the same customer overlap only when **all** of these hold: the salon has
   `parallel_enabled`, both services have `allows_parallel`, they are on different zones,
   and neither specialist is excluded (`allows_parallel = false`). Otherwise they run one after another.
4. A visit may contain at most 30 minutes of idle waiting for the customer (`DEFAULT_MAX_WAITING`).
5. Nothing may start earlier than now + 30 minutes; bookings open 14 days ahead.
6. Hours set for a single date (`dayWindows`, table `work_days`) replace that specialist's weekly windows
   on that date only; time off stays a busy interval (via `get_busy_intervals`).

Search: for each day, starting anchors use one-minute precision regardless of the legacy salon `slot_step_min`. The next booking is allowed exactly at the prior item's `busy_end` (service duration plus that specialist/service cleanup). Search evaluates representative minute and daypart anchors to keep six-service plans performant. At each anchor every ordering of up to six chosen services (up to 720 permutations) is placed greedily, once preferring the earliest finish and once preferring the lowest price. Duplicates are removed by signature. Six is a technical ceiling because permutation search grows factorially. The public catalog also returns `customer_cancel_min_before`; the final booking dialog shows the account-cancellation cutoff, and guest bookings are directed to contact the salon for cancellation.

Ranking: soonest = earliest day, then earliest end, then price; cheapest = lowest total;
shortest = smallest span. The list is then filled with other days and parts of the day
(morning / afternoon / evening) so the customer sees real variety.

A salon may hide service durations (`show_durations = false`). `toPublicSuggestions` removes item ends, aggregate end and the shortest tag; cleanup occupancy and waiting never leave the server. The customer sees the visit start and the server-computed parallel indicator.
A salon may hide service durations (`show_durations = false`). The server projects engine suggestions
through `src/lib/public-plan.ts` before returning them: per-service end times, specialist busy-end
(cleanup occupancy), and internal waiting data are never exposed when not needed. When durations are
hidden, both item end times and the aggregate visit end are `null`; the UI explains that total visit
length depends on the selected services. The duration-based `shortest` tag is also omitted. The server
computes the parallel-services indicator before removing private item end times.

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

Historical note: the former Lovable OAuth button/broker has been removed. Legacy Google sign-in in the task branch uses Supabase native OAuth; provider availability still depends on Supabase Auth configuration and network reachability.

Written and tested in code, waiting for schema proposal 0006 and the owner's check (branch
`feature/specialist-self-service-v2`, based on `fix/public-duration-leak`): specialist sign-in with permissions, stations, specialist workspace
(services with duration, cleanup/rest, price and station; weekly table; Jalali monthly calendar with per-date
hours; time off). Until 0006 is applied, booking ignores per-date hours and the panel lists managers only.

Next: follow `docs/PROJECT_MASTER_PLAN.md`; `roadmap.md` preserves phase order/history only.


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

## 10. Integrated feature stack (2026-12-20)

Branch `integration/feature-stack-staging-0017` = PR #9 migration path (0000-0017) + all app features of
PRs #1-#8. `types.ts` there matches schema 0017. Server code uses the typed client only; any new
`as unknown as SupabaseClient` is a regression.

## 11. Staging browser checks (Hark, 2026-12-20)

`scripts/staging/e2e/` (see its README): Playwright drives the app (vite dev with staging env) against
staging only. `booking.e2e.mjs` covers the guest booking path and its guards; `password-reset.e2e.mjs`
covers recovery link → new password → sign-in. Email delivery needs custom SMTP on Supabase Auth.


## Current test environment (2026-12-26)

- Staging Supabase project: `hafrlbsrjbusxciaidjb` (Frankfurt). Production is separate and must not be changed during preview work.
- Staging Auth: phone provider enabled and phone confirmation disabled for the test phase. New accounts use mobile + password without an SMS code; `profiles.phone_verified_at` remains empty until real verification is introduced.
- Both business verification switches remain false in Staging for this phase. Do not infer verification from Supabase Auth's phone-confirmed state.
- Legacy email/Google accounts still exist in the current Staging implementation; the approved target is mobile-only. Migrate each account safely to a verified mobile identity without duplicating accounts or losing salon memberships.
- The preview deployment uses the Arvan test hostname. The permanent domain `tekodak.ir` is not part of this preview.
- Migration 0018 (`0018_front_desk_and_account_invites`) is applied on Staging. The two front-desk policies and the `is_salon_front_desk`, `invite_member_user`, `salon_member_list` and `set_booking_status` functions are present there; Production remains out of scope.


## Customer navigation and salon registration (2026-12-27)

- The authenticated booking history route `/bookings?new=1` shows a salon chooser while
  preserving the account shell. Customers select a salon there and continue to `/salon/:slug` for
  service, specialist and time selection. New-booking actions must not send customers to the homepage.
- Salon owners enter registration through the separate public menu action `/auth?next=salon-register`.
  After authentication the validated intent returns them to `/panel/register`. The customer account
  panel is not a salon-registration entry point.
- Salon logos, salon photos, specialist photos and line/service portfolios remain a separate Phase 5
  deliverable. Demo imagery is not uploaded salon content.

## Binding product decisions — 2026-12-28

این بخش تصمیمات محصولی جدید را از وضعیت فعلی کد جدا می‌کند. در صورت تعارض توضیحات قدیمی‌تر این راهنما با این بخش، سیاست محصول این بخش ملاک توسعه آینده است؛ اما وضعیت واقعی پیاده‌سازی باید صادقانه گزارش شود.

### Identity policy — mobile only

- شماره موبایل تأییدشده، شناسه اصلی حساب مرکزی است.
- محصول نهایی مسیر ثبت‌نام/ورود با ایمیل یا Google/Gmail، بازیابی ایمیلی و دعوت ایمیلی ندارد.
- OTP/تأیید مالکیت موبایل برای هویت پایه Phase 1 است؛ پیامک یادآوری و اطلاع‌رسانی در Phase 2 است.
- حساب‌های قدیمی ایمیلی/Google باید با مهاجرت امن به شماره موبایل منتقل شوند؛ حساب تکراری یا از دست‌رفتن عضویت سالن قابل قبول نیست.
- **وضعیت کد:** مسیرهای قدیمی ایمیل/Google و بازیابی ایمیلی هنوز در کد/مستندات تاریخی دیده می‌شوند و با این تغییر مستنداتی حذف نشده‌اند. تا زمان مأموریت جداگانه پیاده‌سازی و تست مهاجرت، آن‌ها را قابلیت نهایی محصول معرفی نکنید و توسعه جدیدی بر مبنای آن‌ها انجام ندهید.

### Setup dashboard

صفحه اصلی پنل سالن باید داشبورد تصویری پیشرفت راه‌اندازی داشته باشد: سبز برای تکمیل، قرمز برای ناقص، و وضعیت مجزا برای در حال انجام/مسدود. درصد پیشرفت از داده واقعی سمت سرور محاسبه می‌شود؛ مرحله‌ها قابل ورود هستند و پیش‌نیازهای انتشار از گزینه‌های اختیاری جدا می‌شوند. جزئیات در `docs/phases/phase-01-foundation.md` است.

### Single roadmap authority

- `docs/PRODUCT_DECISIONS_AND_ROADMAP.md`: مرجع تصمیمات محصول و ساختار فازها.
- `roadmap.md`: تنها نقشه راه اجرایی و چک‌لیست واحد.
- `docs/phases/phase-01-foundation.md`: جزئیات Phase 1.
- `docs/PROJECT_GUIDE.md`: واقعیت فنی کد و وضعیت قابلیت‌ها.
- `docs/ai-work-log.md`: شواهد و تاریخچه کارهای واقعاً انجام‌شده.

شاخه‌های قدیمی، PRها و نسخه‌های قبلی roadmap نباید به‌عنوان برنامه جایگزین انتخاب شوند. شاخه مرجع فعلی: `preview/salonos-orchid-integration`.



## 12. Current implementation snapshot — 2026-12-29

- Integration code verification commit: `bdf6aaf1a278103fe9ebe33fe5573191590bbbab`; GitHub Actions run `52560310438` passed (25 files / 263 tests, build, TypeScript, ESLint). Staging API suite run `52560310655`: 68 pass, 0 fail, 2 SMTP skips; cleanup verified. Browser checks are blocked pending Staging secret rotation. Current authoritative status and next steps are in `docs/PROJECT_MASTER_PLAN.md` and `docs/ai-work-log.md`; the Staging browser workflow is manual-only pending secret rotation.
- Staging `hafrlbsrjbusxciaidjb` is ACTIVE_HEALTHY. Drizzle has 19 rows matching journal 0000–0018; migration 0018 is present. No migration was executed during this review.
- Read-only Staging catalog: 23 public tables (all RLS enabled), 73 policies, 76 public functions and 16 triggers.
- Staging `booking_requires_verified_phone=false`; create_booking and create_customer_booking execute only as service_role, and booking_items has a GiST exclusion constraint on specialist + [start_min,busy_end_min). This supports atomic specialist-overlap protection; current database concurrency tests remain pending.
- PR #16 is already squash-merged into preview. Its confirmation dialog, six-service account limit and front-desk/phone booking are present; latest preview CI and preview deploy passed.
- Setup dashboard from PR #15 is integrated and covered by tests/build/typecheck/lint on the integration branch; browser acceptance remains pending.
- Scheduling now uses one-minute starts, includes specialist/service cleanup in busy_end, permits the next booking exactly at busy_end and requires cleanup to fit the specialist work window. Vitest/CI verified; live browser acceptance remains pending.
- Supabase flags RLS disabled on `drizzle.__drizzle_migrations`; read-only grants check found no anon/authenticated schema/table grants, so current API exposure was not demonstrated. Review before any change.
- **Superseded historical note:** Lovable-specific build compatibility and preview-auth coupling were removed on `task/remove-lovable-build-dependency` (PR #17). Native Vite/TanStack/Nitro configuration builds the standalone `.output/server/index.mjs`; OPS-001 is Verified on that branch. PR #17 remains unmerged, so the release branch does not receive this change until an authorized merge.
- Full browser journeys, current-head RLS/tenant-isolation tests and live database concurrency tests remain unverified.


## 2026-12-29 Staging verification checkpoint

- Staging API suite: 68 passed, 0 failed, 2 skipped for missing custom SMTP. Test-owned users, salons, admin rows and Storage object were cleaned; post-run counts returned to the pre-test totals.
- Owner decision (2026-12-30): Staging key rotation and exposed-log cleanup are deferred; limited pre-launch use without sensitive/real data is accepted temporarily. Do not run workflows that require the rotated key. Rotation, secret update and log cleanup remain mandatory before real data or Production.
- No migration, Auth configuration, Production data, main branch or Production deployment was changed.


## وضعیت تحویل نسخه — 2026-12-30

برای وضعیت جاری و محدودیت‌های نسخه یکپارچه، مرجع واحد `docs/PROJECT_MASTER_PLAN.md` و صورت‌جلسه تحویل `docs/RELEASE_HANDOVER.md` است. آخرین Branch CI روی HEAD تحویل موفق است (25 فایل / 263 تست، build، typecheck و lint). ارسال ایمیل بازیابی در Staging با محدودیت نرخ 429 مواجه شده، اما مسیر ذخیره رمز و ورود با رمز جدید موفق بوده است. هیچ Migration یا تغییر Production در این مرحله انجام نشده است.


## Build and hosting independence — 2026-12-30

- Vite is configured directly with the official TanStack Start, React, Tailwind and Nitro Vite plugins plus Vite TypeScript path resolution and an explicit `@` alias for legacy JSX imports. Nitro emits the standalone `.output/server/index.mjs` Node server used by the existing Dockerfile. The build no longer imports or installs a Lovable Vite configuration package.
- Supabase browser authentication uses the standard browser storage supplied by Supabase; the Lovable editor session broker has been removed.
- Mobile/password sign-in and legacy email/password sign-in remain. The Lovable OAuth SDK and button have been removed. Legacy Google sign-in now uses Supabase's native OAuth API; no Supabase Auth provider settings were changed.
- Lovable-only error telemetry, editor metadata and package-manager exceptions have been removed. Supabase environment errors now describe the application's own environment variables.
- This code path builds and runs independently of Lovable. CI passed on final task-branch commit `cc4d7058e71e84d1c7a1b3e1b138610bc76d9410`: 25 test files / 263 tests, production build, TypeScript and changed-file ESLint. OPS-001 is Verified on PR #17; PR is open and unmerged. No Production, Supabase configuration, migration, Auth setting or deployment was changed.


## CRM customer foundation — 2026-12-31 (Phase 3, migration 0020 — renumbered from 0019 in consolidation, NOT applied)

- Branch `task/phase3-crm-customer-foundation` (base `preview/salonos-orchid-integration`).
- `salon_customers`: one row per customer per salon, unique `(salon_id, phone_key)`; `phone_key` =
  `crm_phone_key(customer_phone)` (Persian/Arabic digits, spaces, +98/0098/98 normalised to `09…`).
  Filled once from existing bookings by 0020, then by triggers on `bookings` (insert, and
  `customer_user_id` set by `create_customer_booking`). Holds latest name and the linked customer
  account if any; no account is created, no booking row is copied or changed. A person who used two
  different mobiles is two customers (no merge rule yet).
- History: `salon_customer_visits(_customer)` reads `bookings` + `booking_items` (+ service and
  specialist names, archived ones included): day, start, items, status, `total` (booked sum; no
  payments table). `salon_customer_list(_salon, _search, _limit)` gives visits / completed / last day.
  Both SECURITY DEFINER with an explicit `is_salon_front_desk` check; others get no rows; anon none.
- `salon_customer_notes`: private notes (1–2000 chars) per customer and salon; composite FK
  `(customer_id, salon_id)` keeps a note in the customer's salon. RLS: read/write by the salon's front
  desk (active owner/manager/receptionist); edit/delete by the author or a manager; author forced to
  `auth.uid()`; salon/customer/author immutable; column grants only `salon_id, customer_id, body`
  (insert) and `body` (update). Customers, specialists, other salons and platform admins: no access
  (central access is ADM-03, owner decision).
- Server: `src/lib/crm.server.ts` / `crm.functions.ts` (caller's token; `getSalonCustomers`,
  `getSalonCustomer`, `add/edit/removeSalonCustomerNote`). UI (2026-12-31): `/panel/$slug/customers`
  and `/panel/$slug/customers/$customerId`, linked from the bookings page. Everything is behind the
  `crm` feature flag (OFF by default) until 0020 is applied.
- Extension: consultation forms, preferences, loyalty, waitlist and reviews should reference
  `salon_customers (id, salon_id)` the same way the notes do.
- Checks: `docs/schema-proposals/check-0020.mjs` (PGlite) and `check-0020-api.mjs` (local GoTrue +
  PostgREST stand-in, never Staging/Production).


## Consolidation — 2026-12-31 (`integration/salonos-clean-consolidated`)

- Base: `preview/salonos-orchid-integration` @ `27e9443`. Merged PR #18 (SEC-002, migration 0019) and
  PR #19 (CRM, renumbered to migration 0020). Journal: idx 19 `0019_active_specialist_read_access`,
  idx 20 `0020_crm_customer_foundation`. Neither is applied anywhere.
- Feature flags: `src/lib/features.ts` is the only switch. A feature is ON only when its key is in
  `VITE_SALONOS_FEATURES` (comma separated) at build time; the Dockerfile does not pass it, so Preview /
  VPS builds keep every flag OFF. Use `isFeatureEnabled("<key>")` in both the server function (answer
  as "no access" when off) and the UI (hide links, show a "not active yet" page). Do not scatter env
  checks elsewhere. Current keys: `crm`.
- `STATUS_LABEL` for bookings moved to `src/lib/booking-status.ts` (shared by bookings and CRM pages).
- Dead code removed: `getMySalons` / `listManagedSalons` (superseded by `getMyStaffSalons` /
  `listMySalons`).
- `src/routeTree.gen.ts` is committed regenerated (walk-in route ID corrected to `$slug_`); after
  adding a route run `vite build` (or the dev server) and commit the generated file.
- CI (`branch-ci.yml`): runs on Preview, `integration/**`, `task/**` and PRs into Preview; adds PGlite
  contract checks `check-0018`, `check-0019`, `check-0020`.
- Checks: `docs/schema-proposals/check-0019.mjs` (SEC-002: active / removed / invited / outsider /
  anon, re-activation, inactive services, function ACL).
- PR #15's booking-horizon proposal kept as `docs/schema-proposals/proposal-booking-horizon-and-lead.sql`
  (unnumbered, not a migration).
- Deleted branches keep a tag `archive/branch/<name>` on their last commit (restore with
  `git push origin archive/branch/<name>:refs/heads/<name>`).


## وضعیت جاری نسخه مستقر — 2026-12-31 (مرجع: سند مادر)

این بخش بر تمام snapshotهای تاریخی بالاتر مقدم است. برای وضعیت جاری و اولویت اجرا فقط به `docs/PROJECT_MASTER_PLAN.md` و برای چک‌لیست به `roadmap.md` رجوع کنید.

- شاخه مرجع: `preview/salonos-orchid-integration`.
- Commit مستقر روی VPS: `e6b41a0be6f19f279c31ccbedf72c2ab83daa6c4`.
- PR #20 ادغام شده است؛ Migrationهای 0019 و 0020 روی Staging اعمال شده‌اند.
- CRM در Build نسخه Preview/VPS از طریق `VITE_SALONOS_FEATURES=crm` فعال شده است؛ پذیرش تعاملی CRM در مرورگر هنوز pending است.
- Deploy run `52909730512` و Branch CI run `52909730449` موفق‌اند؛ HTTP داخلی VPS برابر 200 و Nginx فعال گزارش شده است.
- دسترسی عمومی hostname/HTTPS و Browser E2E نسخه جاری مستقلاً تأیید نشده‌اند.
- شاخه‌های باقی‌مانده، کدهای خارج از Preview و تصمیم عدم ادغام PR #14 در سند مادر بخش 2 ثبت شده‌اند.
- Production و `main` تغییر نکرده‌اند.
