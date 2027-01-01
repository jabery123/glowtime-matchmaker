## 2026-12-29 — PR #16 review and follow-up fixes (Base44 + ChatGPT)

- Base44 created Draft PR #16 from `base44/phase1-booking-operations` into `preview/salonos-orchid-integration`, based on `1eadfe1`; two commits, seven original files. No tests, lint, typecheck or build were run by Base44.
- Review found the signed-in customer booking validator (`accountBookingInput`) still capped visits at five even though guest booking and suggestion search accepted six. The shared limit is now six for both paths, with a regression test for six accepted / seven rejected.
- Final booking confirmation now includes each service price, start times even when durations are hidden, and, for signed-in customers, the profile mobile number. It also displays the salon's configured `customer_cancel_min_before`; guest bookings are told to contact the salon to cancel. The front-desk confirmation includes per-service price, visible time/duration details and the cancellation cutoff. The daily bookings page links to the new front-desk page.
- **GitHub Actions run 96** on commit `308739e`: Vitest 24/24 files and 249/249 tests passed; production build passed; `tsc --noEmit` passed; ESLint passed for all 9 changed source files. [Run details](https://github.com/jabery123/glowtime-matchmaker/actions/runs/52525141491).
- No schema or migration changes. No staging/production, Auth, SMS or deployment changes. No live browser acceptance, real-role/RLS test or database concurrency test was performed.

# AI work log

## 2026-12-19 Hark: Supabase staging and migration reconciliation (branch hark/staging-migrations)
- Created staging project hafrlbsrjbusxciaidjb; restored public + drizzle from the 2026-12-18 backup
  (counts equal to the dump: 12 tables, 17 functions, 50 policies, 8 triggers, 9 migration rows, same data rows).
- Ported chain 0007-0012 as 0009-0014 on top of main's 0000-0008; added 0015 (anon EXECUTE), 0016 (column
  UPDATE grants; a manager could self-approve a salon), 0017 (private bucket limits). All applied on staging only,
  each recorded in drizzle.__drizzle_migrations with its file hash.
- Real checks: scripts/staging/supabase-staging.test.mjs 68 passed, 0 failed, 2 skipped (e-mail needs SMTP).
- Not done: app branch not yet rebased on this migration path; no staging build of the app; production untouched.
# AI Development Work Log

This file is the hand-off record for AI agents and human contributors. Read it before starting a task.
Do not repeat a full architecture or security audit unless the assigned task specifically requires it.

## 2026-12-19 — PR #8 review fix: public details respect admin review

- **Fix (0012, still NOT applied):** `salon_public_details` (granted to anon) showed values of fields with
  `needs_admin_review = true` before any review. Now such a value is shown only when `salon_field_reviews`
  has an `accepted` row for that salon and field; fields without review need behave as before. Not
  reviewed, cleared to pending (no row), rejected, accepted only in another salon, or changed after
  acceptance (review reset): hidden.
- **check-0012** section 10b, as anon and as a signed-in stranger, one field per state. With the old
  function 14 of these checks fail.
- **Run (2026-12-19):** check-0012 PGlite 338/338, `--pg` 353/353 twice; check-0007 102, check-0008 35,
  check-0009 37, check-0010 49, check-0011 117 and `--pg` 124; Vitest 213/213; tsc 0; ESLint changed files 0;
  build 0. Not Supabase; no CI.

## 2026-12-19 — Registration field management for platform admins (0012)

- **Branch:** `chatgpt/salon-registration-management`, based on `hark/membership-lifecycle` (ff48f04).
  Draft PR into that branch; not merged.
- **Migration `0012_registration_field_management.sql`** (NOT applied to any database): four admin-only
  SECURITY DEFINER functions (`admin_registration_fields`, `admin_create_registration_field`,
  `admin_update_registration_field`, `admin_reorder_registration_fields`), each checking the reason
  (3..500 characters after trimming) itself and writing `field.create` / `field.update` / `field.reorder`
  to `admin_audit_log`; no write grant added. Key, kind and source can never change (trigger, also for the
  database owner); table CHECKs keep `name` active and required, owner and file fields private, salon
  columns public. At most 60 active fields on insert and on re-activation (trigger under an advisory
  transaction lock, any role). Extra values are checked by kind and phones are normalised (Persian / Arabic
  digits, whitespace, '-', +98 -> 0) and must match `^\+?[0-9]{5,20}$`; the salon phone column uses the
  same normalisation and pattern. `salon_public_details(uuid)` returns public non-file values of a public
  salon. Changing the rules writes no salon or status-history row.
- **App:** `/admin/fields` (Persian, RTL): list with value counts and missing counts per status, edit
  (locked settings disabled, impact text for draft / pending / approved), new field, reorder; every change
  asks for a reason. Owner form shows value problems inline; `saveOnboarding` checks and normalises values
  before calling the database. Approved / suspended salons show missing fields only as information.
- **Shared phone fixture:** `src/test/fixtures/phone-cases.json` (21 cases) is checked by Vitest against
  `normalizePhone` / `valueProblem` and by check-0012 against `normalize_phone`, stored values and the
  salon phone column.
- **Run (2026-12-19):** Vitest 213/213 (21 files); tsc 0; ESLint changed files 0 (whole project: same 641
  older findings as ff48f04, none in changed files); build 0. check-0012 PGlite 297/297; `--pg` 312/312
  twice (embedded-postgres reports 19.0), including concurrent create / activation at 59 active fields,
  concurrent reorders and updates. check-0007 102, check-0008 35, check-0009 37, check-0010 49 (0008-0010
  also apply 0012), check-0011 117 and `--pg` 124, all passing. Not Supabase; no CI.

## 2026-12-18 — PR #7 final validation (Hark)

- **Fix (0011, not applied anywhere):** the history note was read from a session setting for every
  membership change, so a caller able to set it could attach a forged note to another change; now only a
  removal / leave records a note (set by `remove_member` for that statement).
- **check-0011.mjs** gained re-invite after cancel, privilege and SECURITY DEFINER checks (no write grant
  on `salon_members` or its columns, no write on history, pinned `search_path`, nothing for anon, temp
  table shadowing), and `--pg`: a real PostgreSQL 17 (binaries from the embedded-postgres npm package,
  temporary data folder) with concurrent owner removals, simultaneous demotions and an owner-less salon
  whose two managers leave at once. With the salon lock removed from the guard, those checks fail.
- **Run (2026-12-18):** Vitest 161/161 (password-recovery 29/29, membership 16/16); tsc 0; ESLint changed
  files 0; build 0. check-0011 PGlite 117/117, `--pg` 124/124 on PostgreSQL 17.5; check-0006..0010 83, 101,
  34, 36, 48 all passing. Not Supabase; no CI.

## 2026-12-18 — Membership lifecycle and access control (Hark)

- **Branch:** `hark/membership-lifecycle`, based on `hark/account-password-recovery` (gate fix 0ce46ed:
  the reset form also opens for a fresh recovery-token session; a forged link still cannot reuse an
  ordinary session). Not merged.
- **Reused:** `salon_members` (roles owner / manager / receptionist / specialist from 0007, statuses,
  `invite_member`, `respond_to_invitation`), `is_salon_manager` / `is_salon_staff` / `specialist_can`.
  `admin_audit_log` stays admin-only (it holds platform decisions), so membership history has its own
  table rather than opening that one to salon managers.
- **Migration `0011_membership_lifecycle.sql`** (NOT applied): status `cancelled`; partial unique indexes
  (one live row per email / user / specialist) replacing 0002 / 0006 / 0007 uniques; `salon_member_events`
  + history trigger; last-owner guard trigger (also against the service role; account or salon deletion
  allowed and recorded); direct INSERT / UPDATE / DELETE on `salon_members` revoked; functions listed in
  PROJECT_GUIDE (0011).
- **App:** `/panel/$slug/members` (Persian, RTL): invite manager (owner) or receptionist, cancel, change
  role (owner), remove / leave, ended memberships, history. Staff page: grant / permissions / revoke now
  call the 0011 functions; a pending login shows «در انتظار پذیرش دعوت» and «لغو دعوت».
- **Behaviour to know:** access ends on the next request after removal (every check reads the row).
  A suspended (banned) Supabase account keeps a valid access token until it expires (default 1 hour);
  a deleted account's memberships are deleted and recorded, and a salon whose only owner deleted their
  account is left without an owner for a platform admin to fix. Receptionist: membership and staff read
  only; front-desk screens are the next stage. The app code needs 0011 applied with it.
- **Validation run (2026-12-18):** Vitest 161/161 (18 files; membership.test.ts 16/16); tsc 0; build 0; ESLint new
  files 0 (panel.$slug.tsx keeps its 5 older prettier findings). PGlite: check-0011 103/103, check-0010 48/48,
  check-0009 36/36, check-0008 34/34, check-0007 101/101, check-0006 83/83. Not run on Supabase; no CI.

## 2026-12-18 — Password recovery and change (Hark)

- **Branch:** `hark/account-password-recovery`, based on `hark/salon-operating-schedule` (PR #5). Not merged.
  No migration; nothing stored in the project database (Supabase Auth keeps passwords and tokens).
- **Forgot:** link «رمز عبور را فراموش کرده‌اید؟» on `/auth` (sign-in tab) → `/auth/forgot`
  (`auth_.forgot.tsx`): `resetPasswordForEmail(email, { redirectTo: origin + "/auth/reset" })`. The same
  Persian message for every outcome that could reveal an account (unknown email, failed send, per-account
  wait); only an invalid email, the project-wide email rate limit and a network failure are shown.
- **Reset:** `/auth/reset` (`auth_.reset.tsx`, client only). The link is read from the address bar on first
  render (`readRecoveryLink`: recovery / expired / invalid / none) plus the `PASSWORD_RECOVERY` event. Expired
  or invalid link, or the page opened without a link (even while signed in), shows no form. New password +
  repeat (min 8 characters, max 72 bytes, must match), then `updateUser` and `signOut({ scope: "global" })`
  so the link's session and every other session end; the user signs in again from `/auth`.
- **Change:** `ChangePasswordForm` at the bottom of `/panel`. Current password checked with
  `signInWithPassword` (fresh authentication), then `updateUser`, then `signOut({ scope: "others" })`.
  Google / Lovable-only accounts see a pointer to the forgot link instead of the form.
- **Logic:** `src/lib/password-rules.ts` (pure), `src/lib/password-actions.ts` (auth client passed in).
  Google, Lovable, email sign-in and sign-up untouched apart from the added link.
- **Supabase settings needed (Dashboard, not changed by us):** Auth → URL Configuration: Site URL and
  Redirect URLs must include `https://glowtime-matchmaker.lovable.app/auth/reset` (and any preview/custom
  domain + `/auth/reset`); Auth → Email Templates → Reset Password uses `{{ .ConfirmationURL }}`; custom SMTP
  for real users; Email provider minimum password length 8; "Secure password change" may stay on.
- **Validation run (2026-12-18):** Vitest 140/140 (17 files; new password-recovery.test.tsx 24/24); tsc 0;
  build 0; ESLint changed files 0. Not run against Supabase; no CI.

## 2026-12-18 — Salon operating schedule, phase 2 part 1 (Hark)

- **Branch:** `hark/salon-operating-schedule`, based on `hark/customer-booking` (PR #4). Not merged.
- **Reused, unchanged:** `work_hours`, `work_days`, `time_off` (specialist leave: full day, part of a day,
  date range — already in the specialist screen since 0006).
- **Migration `0010_salon_operating_schedule.sql`** (after 0009; earlier files untouched; NOT applied):
  `salons.operating_hours_enabled` (off for every existing salon), `salon_hours` (weekly, several windows
  a day, weekday without rows = closed), `salon_closures` (holiday / closure over a date range, whole day
  or part; reason staff-only), manager-only functions, `get_salon_closed_intervals` (public, no reasons),
  `salon_open_between`, a BEFORE INSERT trigger on `booking_items` (new items only), and
  `replace_weekday_hours` / `set_day_hours` re-created (same bodies) to refuse specialist hours outside the
  salon's hours.
- **Engine:** optional `salonHours` / `closures` in `EngineData`; specialist windows are clipped to open
  time (`src/lib/scheduling/open-hours.ts`, pure). Absent = old behaviour. Server loads them in
  `engineData`, so suggestions and the booking revalidation both use them.
- **UI:** `/panel/$slug/hours` (Persian, RTL, Jalali calendar): switch, weekly windows per weekday,
  holidays with range and partial hours. Link from the salon settings page.
- **Validation run (2026-12-18):** Vitest 111/111 (16 files); tsc 0; build 0; ESLint new files 0, repo 631
  (unchanged). PGlite: check-0010 48/48, check-0009 36/36, check-0008 34/34, check-0007 101/101,
  check-0006 83/83. Not run on Supabase; no CI.

## 2026-12-18 — Fix: no guest fallback for signed-in customers (Hark, PR #4)

- `useBookingAccount`: a signed-in visitor whose account fails to load is now `mode: "error"` with
  `retry`, never guest. The booking form shows a Persian error with «تلاش دوباره» and cannot be submitted;
  the booking call itself refuses anything but account or confirmed guest mode. Guests and incomplete
  profiles unchanged. No migration or engine change.
- Tests: `src/test/booking-account.test.tsx` (guest, account, incomplete profile, error never guest, retry).
  Vitest 99/99; tsc 0; build 0; ESLint changed files 0 (BookingFlow keeps its older prettier findings only).

## 2026-12-18 — Customer accounts connected to booking (Hark)

- **Branch:** `hark/customer-booking`, based on `hark/registration-onboarding` (PR #3). Not merged.
- **Migration:** `drizzle/migrations/0009_customer_bookings.sql` (after 0008; no earlier migration changed;
  NOT applied). `salons.customer_cancel_min_before` (default 120 min); `create_customer_booking` (server only:
  name and mobile from the user's profile, link in the same transaction); `my_bookings()` (own bookings by
  auth.uid(), with salon, services, specialists; end times hidden when the salon hides durations);
  `cancel_my_booking` (own, confirmed, before the salon's cut-off; frees the time).
- **App:** booking page books from the account when signed in (no name/phone/user id in the request,
  strict input), keeps the guest form otherwise; `/bookings` page (upcoming, past, details, status,
  cancel); `/panel` links to it. The 0007 non-atomic link in `placeBooking` was removed; guest bookings are
  never linked. Rescheduling left for a later mission.
- **Validation run (2026-12-18):** Vitest 94/94 (14 files); tsc 0; vite build 0; ESLint new/changed files 0
  (BookingFlow.tsx keeps only its older prettier findings; repo total 631, was 633). PGlite: check-0009
  36/36, check-0008 34/34, check-0007 101/101, check-0006 83/83. Not run on real Supabase; no CI.

## 2026-12-18 — Review fixes for PR #3 (Hark)

- **Migration:** new `drizzle/migrations/0008_registration_review_rules.sql` (0007 unchanged, nothing re-run).
  Test flags: only `name` is required; owner fields follow required_to_submit / required_to_activate /
  needs_admin_review like other sources; mobile present vs verified (`salon_owner_requires_verified_phone`,
  token `owner_mobile:unverified`). New `salon_field_reviews`: one review per field of any source; approval
  needs every filled needs_admin_review field accepted (`:not_reviewed`, `:rejected` block it); changed values,
  files or owner name/mobile reset their review. `admin_update_salon` reviews any field, refuses empty edits,
  audits reason with before/after of changed columns only.
- **App:** admin salon page gains an edit form (`components/account/AdminParts.tsx`) and one review list for
  all fields; owner and admin read reviews from the new table; missing tokens shown in Persian.
- **Validation run (2026-12-18):** Vitest 84/84 (13 files); tsc 0; vite build 0; ESLint on changed files 0
  (repo 633, unchanged); PGlite: check-0006 83/83, check-0007 101/101 (now pinned to 0000-0007),
  check-0008 34/34 (0000-0008). Not run on real Supabase; no CI.

## 2026-12-17 — Registration, membership and salon approval (Hark)

- **Task:** self-service sign-up for salon owners, customers and specialists; salon request with
  configurable fields and documents; approval workflow; central admin review panel; audit.
- **Branch:** `hark/registration-onboarding`, based on `hark/specialist-self-service` (PR #2). Not merged.
- **Database:** new `drizzle/migrations/0007_registration_and_salon_approval.sql`; 0006 moved from
  `docs/schema-proposals/` into `drizzle/migrations/` and both added to `meta/_journal.json` (no drizzle
  snapshots; `drizzle/schema.ts` is empty in this repo). NOT applied to any database. If 0006 was already
  applied by hand, mark it applied in drizzle's table instead of running it again.
  Needs Supabase Auth "Confirm email" ON (email-only invitations and old memberships rely on a verified email).
- **Code:** `registration-rules.ts`, `registration.server.ts`, `registration.functions.ts`, `auth-messages.ts`,
  `components/account/AccountParts.tsx`; routes `panel.register`, `panel.$slug_.onboarding`, `admin.index`,
  `admin.salons.$salonId`; `/auth` gains email + password; `/panel` shows profile, invitations, salon status,
  own bookings. `listMySalons` / `salonAccess` read memberships by user id and status; `placeBooking` can
  link a booking to the signed-in customer (`createMyBooking`, profile name and mobile required).
- **Validation actually run (2026-12-17):** Vitest 77/77 (12 files); `tsc --noEmit` clean; `vite build`
  passed; ESLint on new and changed files 0 errors; whole repo 633 errors as before (untouched files).
  `check-0007.mjs` 101/101 on PGlite 0.6.3; `check-0006.mjs` 83/83 (0000-0006). No real Supabase run; no CI
  in the repo.
- **Not done / open:** not run against Supabase or clicked through; customer booking page still uses the
  anonymous form (the signed-in `createMyBooking` path is not wired into it); SMS/identity provider; member
  removal screen; receptionist permissions; specialist self-application to a salon; owner edits after approval;
  regenerate `types.ts` after 0006/0007 and delete `staff-db.ts`. Behaviour change: logins a manager adds on the
  staff screen now start as invitations the specialist accepts on `/panel`.

## 2026-12-17 — Specialist self-service (access, services, hours, time off)

- **Task:** Manager gives a specialist access; the specialist picks or defines lines and services with
  duration, cleanup/rest time, price and an optional station; weekly hours plus a Jalali monthly calendar
  with hours per date; time off.
- **Branch:** `feature/specialist-self-service-v2`, based on `fix/public-duration-leak` at `c23dfc3`
  (replaces the first patch built on `6db4512`). Pushed 2026-12-17 to branch `hark/specialist-self-service`; draft PR #2 against `fix/public-duration-leak` (not merged).
- **Database:** proposal `docs/schema-proposals/0006_specialist_self_service.sql`, NOT applied. To be
  reviewed by the owner and applied through Lovable; then regenerate `types.ts` and delete
  `src/lib/staff-db.ts`. `drizzle/migrations/` untouched.
  - Specialist role with four permissions, `stations`, `specialist_services.station_id`, `work_days`.
  - UPDATE grant on `specialist_services (duration_min, cleanup_min, price, station_id, is_active)`;
    RLS limits a specialist to own rows; `specialist_id` / `service_id` / `salon_id` are not updatable.
  - Same-salon triggers on `work_hours`, `work_days`, `time_off`, `salon_members`; station salon + line check.
  - Transactional functions `replace_weekday_hours`, `set_day_hours`, `define_specialist_service`.
- **Code:** `staff.server.ts` uses those functions (no delete-then-reinsert). Engine keeps `dayWindows`:
  hours of a date replace weekly hours on that date only; time off stays a busy interval. Booking reads
  `work_days` and ignores a missing table, and still returns suggestions through `toPublicSuggestions`.
- **Validation actually run (2026-12-17):** Vitest 59/59 passed; `tsc --noEmit` clean; `vite build`
  passed (it also regenerated `src/routeTree.gen.ts`; not edited by hand); ESLint on the changed and new files: 0
  errors, 3 warnings (react-refresh); whole-repo ESLint: 633 errors, the same count as on `c23dfc3` (all
  in untouched files). `check-0006.mjs` on PGlite 0.6.3 (in-memory PostgreSQL 19 build; Supabase runs 17), migrations 0000-0006: 65/65
  checks passed; control run with the same-salon triggers and the station line check removed: 7 checks fail, as expected.
- **Fix 2026-12-17 (review of PR #2):** reviewer found the 0006 SELECT policy on `salon_members` covers managers
  only, so `listMySalons` and `salonAccess` could not see a specialist's own row. 0002's "Members can read their
  own memberships" already allowed it; 0006 now adds its own "Specialists can read their own login"
  (`role = 'specialist'` and own email) so it does not depend on 0002. `check-0006.mjs` section 13 (18 checks,
  run with and without the 0002 policy): own row readable, other specialist / manager row / salon B unreadable,
  manager still reads own salon, anon nothing. Control: without the new policy and the 0002 policy, 3 fail.
  `staff-server.test.ts` +4 tests (listMySalons role, salonAccess own workspace, another specialist refused,
  no row refused). Vitest 63/63, `tsc` clean, `vite build` passed, ESLint on changed files 0 errors,
  check-0006 83/83. CI: none configured on the repo.
- **Not done / open:** not clicked through in the live app (needs 0006 applied and a signed-in manager and
  specialist). Station capacity in the engine; salon-wide closures; a specialist's own visit list.
  `getMySalons` in `panel.functions.ts` is no longer used by the panel home and would list a salon twice for
  a manager once 0006 is applied; remove it after the migration.

## 2026-12-17 — Public booking duration privacy

- **Task:** Prevent private service-duration and specialist-occupancy details from leaking through customer booking suggestions.
- **Branch:** `fix/public-duration-leak`
- **Pull request:** [#1](https://github.com/jabery123/glowtime-matchmaker/pull/1) (draft; not merged).
- **Status:** Code changes committed to the branch. Automated validation has not run in this environment.
- **Changes:**
  - Added `src/lib/public-plan.ts` as the server-side projection from engine plans to customer-safe suggestions.
  - Updated `src/lib/booking.server.ts` to apply that projection before returning suggestions.
  - Updated `src/components/booking/BookingFlow.tsx` to consume the safe response and not display duration/end estimates when hidden.
  - Added `src/test/public-plan.test.ts` for hidden/visible duration behavior.
  - Updated `docs/PROJECT_GUIDE.md`.
- **Privacy contract:** When `show_durations=false`, public suggestions omit per-service end times, aggregate visit end, specialist busy-end/cleanup occupancy, internal waiting time, and the duration-based `shortest` tag. The server computes the parallel-services indicator before removing item end times. When durations are visible, per-service end times are returned, but cleanup occupancy and internal waiting time remain private.
- **Validation still required:** `bunx vitest run`, `bun run build`, and `bun run lint`. Do not merge until these pass and the booking flow is checked.

## Previously reported findings — not re-audited in this task

The Primio and Base44 reviews identified the following items. Treat these as a backlog, not as verified current defects: inspect only the relevant current code when one is assigned.

1. Booking search applies the 30-minute lead time, while booking re-validation may use the current time without the same lead time.
2. Database status-transition enforcement may not match `src/lib/booking-status.ts`.
3. The repository may contain a tracked `.env`; check for exposure without printing secret values, and rotate any exposed credentials.
4. Salon-wide closures/holidays may not be represented by the current time-off model.
5. The product may lack a complete salon onboarding flow (create salon and invite its manager).
6. Public booking creation may need rate limiting and anti-bot protection.
7. Weekly work-hours and time-off management screens may still be missing.
8. Scheduling search uses a 30-minute anchor even when the salon grid is 15 minutes.
9. The UI may not clearly enforce the five-service request limit.

## Rules for the next AI task

- Read `AGENTS.md`, `docs/PROJECT_GUIDE.md`, `roadmap.md`, and this file.
- Do not regenerate a general project analysis or repeat the two prior audits.
- Work only on the assigned task and its directly related files.
- Start from the current target branch, create a separate branch, and never push directly to `main`.
- Preserve the existing architecture and generated-file conventions. Database migrations are owned by this repository and may be added or changed on a dedicated branch only with explicit owner approval; never apply them to Staging or Production without separate approval.
- Add focused tests and run the relevant test, build, and lint commands when an execution environment is available.
- If direct repository editing is unavailable, return a complete patch/diff; do not claim changes were committed.
- Report changed files, behavior before/after, tests actually run and their results, and remaining work.
- Update this log and the project guide when a task changes project behavior or architecture.

## 2026-12-20 Hark: integrated feature stack on the staging migration path (integration/feature-stack-staging-0017)
- Base hark/staging-migrations (PR #9); merged chatgpt/salon-registration-management (PRs #1-#8). Migration chain kept exactly as PR #9 (0000-0017); the chain's old 0006-0012 files dropped, not copied.
- Conflicts: main's fixes kept (real-date check isValidDay, overlapping absences counted once, optional line/station args); the chain's features kept (membership functions, pending invitations, salon status, salon hours, customer account booking).
- src/integrations/supabase/types.ts regenerated with Supabase's generator from the staging schema (= 0017); casts removed: staff-db.ts deleted, loose() helpers and untyped rpc() wrappers removed.
- Checks run: tsc 0 errors; vitest 21 files / 215 tests passed; vite build OK (routeTree.gen.ts unchanged); eslint on changed code clean apart from prettier errors already present on main or the chain.
- Not run: browser tests, real-DB checks for app code (scripts/staging/supabase-staging.test.mjs exists from PR #9; not re-run here).

## 2026-12-20 Hark: cleanup on integration/feature-stack-staging-0017 (PR #10)
- Salon columns: `salonColumnValues` / `salonColumnValue` (registration-rules.ts) replace the
  `as unknown as Record<string, string>` casts in onboarding and admin salon pages; only SALON_COLUMNS
  are readable by field key, `changedFields` and the admin form are typed by SalonColumn.
- One manager-invite path: onboarding uses `changeSalonMember` (membership.server → invite_member);
  `inviteSalonMember` / `registration.server.inviteMember` removed. Specialist logins stay on staff.server.
- Removed "migration not applied" fallbacks (missingSchema, `ready`, reason "missing") in registration,
  registration-fields, salon-schedule and booking servers and their screens; database errors now surface.
- check-0007…0012: filename cut-offs moved to the main numbering (0009…0014), stand-in storage.buckets got
  Supabase's file_size_limit / allowed_mime_types columns. All six pass on PGlite.

## 2026-12-20 Hark: MVP launch readiness (branch mvp/launch-readiness, from Lovable 4c0a362)
- Reviewed 4c0a362 against 19e14eb: 16 of 22 files are formatting only (checked by formatting both
  versions with prettier); real changes are Jalali dates, settings links, upload button, member status
  labels. No migration, policy, permission or types change.
- Fix: registration dates used the UTC day (`created_at.slice(0, 10)`); now `tehranDayOf()` (format.ts,
  tested). Persian timestamps no longer sit inside `dir="ltr"`.
- New `scripts/staging/e2e/`: real Chromium checks against staging only. Booking 16/16 passed;
  password reset: link, reset page, new password, sign-in, used-link and no-link refusals passed; email
  delivery BLOCKED (no custom SMTP; built-in mailer refuses non-team addresses, 2 mails/hour).
- Staging Auth: redirect allow list set to `http://127.0.0.1:8080/**` (staging only).
- CI: branch-ci also runs on mvp/launch-readiness; generated-file exclusion fixed to `src/routeTree.gen.ts`.

## 2026-12-26 Hark: mobile sign-in and role workspaces (branch hark/phone-auth-role-panels, from mvp/launch-readiness)
- Sign-up / sign-in with mobile + password on Supabase Auth's own phone identity (no code sent in the
  test phase: staging Auth phone provider on, "Confirm phone" off). Profile keeps name + mobile,
  `phone_verified_at` stays empty. Existing switches `platform_settings.booking_requires_verified_phone`
  and `salon_owner_requires_verified_phone` (both false) remain the policy for later.
- Older email / Google / Lovable accounts keep signing in; they can add a sign-in mobile (server, Auth
  admin API; one account per number, never merged). Profile mobile of a mobile account = its sign-in.
- Password: change works for mobile accounts (checks current password with the mobile); no SMS
  recovery yet, so a platform admin can issue a temporary password (audited in admin_audit_log).
- Roles: workspaces (owner, manager, receptionist, specialist, customer, admin), top-bar switcher,
  hub redesign ("Orchid Glow", docs/design/role-panels.md), sign-in lands in the only work place.
- Migration 0018 (written, PGlite-checked, NOT applied anywhere): receptionist front desk (read
  bookings, set status) and invite_member_user (invite an account by id, for mobile-only accounts).
  The app calls it through `src/lib/db-0018.ts` until types.ts is regenerated.
- Real browser E2E on staging: scripts/staging/e2e/phone-auth-roles.e2e.mjs.


## 2026-12-26 — Hark + Base44 integration preview

- Hark mobile/password authentication, role workspaces and account management are integrated with the existing SalonOS feature stack on a dedicated preview branch.
- Base44 homepage components are adapted to the real SalonOS public salon/service queries. No fictitious price, specialist-count or image fields are read from the database; missing optional data stays empty.
- The Lovable-specific migration-ownership block was removed. GitHub is the source of truth; repository/database writes require explicit owner approval.
- The Arvan preview workflow is scoped to the preview branch and checks that the deployment environment points to Staging project `hafrlbsrjbusxciaidjb`.


## 2026-12-27 — Customer navigation and salon registration entry

- Corrected the customer account's new-booking destination: `/bookings?new=1` shows a salon
  chooser inside the authenticated account shell, then links directly to the chosen salon booking flow.
- Removed salon registration from the customer workspace. Public navigation and salon CTAs use the
  separate `/auth?next=salon-register` menu intent; after authentication users return to `/panel/register`.
- No database schema, migration, Auth provider setting, Production resource or booking engine changed.
- Salon/logo/specialist/line/service photo and portfolio storage remains the next Phase 5 task; it must
  be a real upload/storage/gallery feature, not demo images.
- Validation pending CI/build and owner browser retest on Staging.

## 2026-12-28 — Owner-approved canonical roadmap and product decisions

### Owner decisions
- Approved the consolidated seven-phase roadmap and the Phase 1 first-real-salon operational scope.
- Confirmed mobile-only identity: verified mobile number is the central account identifier. Email/Google registration, sign-in, recovery and email-based invitations are not part of the target product.
- Confirmed a visual, dependency-aware Setup progress map at the top of the salon management dashboard. Completed steps are green; incomplete steps red; in-progress/blocked states must be distinguishable. Progress is derived from real persisted configuration, not manual checkboxes.
- Confirmed the independent specialist marketplace belongs in Phase 7 and must never block salon onboarding.

### Documentation changes
- Replaced the competing legacy root roadmap with one ordered execution checklist.
- Added the detailed Phase 1 specification at `docs/phases/phase-01-foundation.md`.
- Updated product decisions, repository instructions and technical handover to point to one canonical roadmap.
- Preserved historical implementation notes; legacy email paths are explicitly identified as existing code that must be migrated/retired in a separate implementation task.

### Scope and validation
- Documentation-only change on `preview/salonos-orchid-integration`.
- No application code, SQL migration, database, Staging, Production, PR merge or deployment was changed.
- No tests or browser acceptance were run because application code was not changed.
- Follow-up implementation work must separately plan mobile OTP, safe legacy-account migration, admin login, Setup dashboard and the Phase 1 operations.



## 2026-12-29 — Product decision recorded: one-minute scheduling precision

- Owner approved the target behavior: each specialist-service offer blocks that specialist for exactly `duration_min + cleanup_min`; cleanup remains independently configurable per specialist and service.
- The next booking for that specialist may start exactly at the resulting `busy_end` (e.g. 20-minute service + 5-minute cleanup at 10:00 permits the next start at 10:25).
- The salon's legacy 15/30-minute `slot_step_min` must not round or reject otherwise valid starts. Target precision is one minute.
- A one-minute candidate grid increases in-memory candidate evaluation (about 15x vs 15-minute steps, 30x vs 30-minute steps), not database writes or query count by itself. Benchmark multi-service/permutation workloads; optimize candidate generation if needed while preserving minute precision.
- This is a recorded product decision, **not an implementation claim**. No code, migration, database, merge or deployment changes were made for this decision.


## 2026-12-29 — Comprehensive inventory, archive and integration baseline

- Repository source: `preview/salonos-orchid-integration` at `aff8c130a0a8bd733ace61d1e37e32ac4a411de5`. Captured 24 original branches, 16 PRs and zero tags. PR #16 was already squash-merged at `b6fe55464887d7f9eb999bec4eaa53edb1e11f7e`; PRs #1–#15 remain open Drafts.
- Created archive branch `archive/salonos-complete-history` at `85b02f39852bb11827512da99ddeb038c6234c5e` with branch/PR/commit/migration/feature inventories, historical decisions, manifest and 24 branch commit/tree pointers. No historical ref was deleted or rewritten.
- Archive limitation: local Git clone could not resolve GitHub in this execution environment; no Git Bundle or ZIP snapshots were created. The archive is a SHA/tree snapshot index, not an offline bundle. Full per-commit enumeration beyond branch heads remains an open archive task.
- Read-only Staging review: ACTIVE_HEALTHY; Drizzle 19 rows match journal 0000–0018 timestamps; 0018 is present. Public catalog: 23 tables, 73 policies, 76 functions, 16 triggers; all 23 public tables have RLS enabled. No migration or data write was performed.
- Staging booking policy: `booking_requires_verified_phone=false`. `create_booking` and `create_customer_booking` are executable only by service_role (not anon/authenticated); exclusion constraint protects same-specialist overlap through `busy_end_min`. The salon-hours trigger still checks service end rather than busy_end; DB parity remains an issue.
- Security findings: advisor flags RLS-disabled `drizzle.__drizzle_migrations` (no anon/auth schema/table grants found), four anon-callable SECURITY DEFINER read functions, 44 authenticated-callable SECURITY DEFINER functions, four mutable-search_path functions and leaked-password protection disabled. No automatic fixes applied.
- Source preview CI passed Vitest/build/TypeScript/changed-file ESLint; Staging-guarded Arvan preview deploy passed SSH and root HTTP health check. This is not browser acceptance.
- PR #14 mobile OTP migration 0019 is not applied and its mandatory verified-mobile gate conflicts with the 2026-12-29 owner rule. PR #15 setup dashboard had no CI run; selected code was integrated without its proposed SQL migration.
- Integration branch commits: `320a2c0c9a1534e64c280fe34bcbc35746ae2095`, `d635150df1763135f46bc2503b7c000cfcec9a0e`, `873c6ee8a2f29257502a9602c1769a5b86df6d94`, `f462fe10221e471148cbf4564db80739d1d92f58`, `b13c728a6fc793b67f1d12bfca2ae2fa9e71070c`, `b8faa7b778d65ae934bf9085375665af2a6f5cfe`, `37ea270e5c4c2164c4d2f251f26e05dede477a15`, `e3e540dfc08f6881aa84a8024f23fa6cca582887`.
- Integration CI run `52552435056` on `e3e540d` **passed**: 25 test files, 263 tests passed; production build passed; TypeScript passed; changed-file ESLint passed. This verifies code/build quality only, not live browser or Staging write journeys.
- Setup dashboard and one-minute scheduling/cleanup logic are now Verified at code/CI level. Remaining: browser journey, tenant isolation, DB concurrency, resource capacity, database trigger parity and security review.


## 2026-12-29 — Archive commit index completed and integration baseline verified

- Archive branch `archive/salonos-complete-history` updated to `ffe2bfed4254dcea11b685b3c7d41bfb2141fadc`.
- Added `commit-history.json` with 249 unique commit records: all commits reachable from the original preview baseline plus branch-only commits from the ten divergent original branch heads. Each record includes SHA, tree, parents, author/committer, timestamps, message and source branch labels.
- The archive now has complete branch-head/tree inventory, PR inventory, migration inventory and full commit-level index for the 24 original branches. Git Bundle and ZIP snapshots remain unavailable because the local environment cannot resolve GitHub; this limitation is explicit in the manifest. No refs were deleted or rewritten.
- Integration branch documentation baseline committed at `fbb412f0025f3ff97b8617411c424d584ada53f8`; GitHub Actions run `52553118022` passed: 25 test files, 263 tests, production build, TypeScript and changed-file ESLint.
- Verified in code/CI only: setup dashboard from PR #15 and one-minute scheduling, specialist/service cleanup, exact busy_end boundary and work-window cleanup checks. Browser acceptance, Staging write journeys, tenant isolation and live concurrency remain unverified.
- No Staging/Production migration, data write, Auth setting change, Production deployment or main merge was performed.


## 2026-12-29 — Final documentation baseline

- Documentation/task-register commit: `ac642b0d3ba0a5990a5522ed8bd0a45ff6f48ca1`.
- This commit updated the single master plan, task register, technical guide, README and historical roadmap references after the archive commit index reached 249 records.
- Documentation commit CI run `52553762391` passed. Code verification remains `fbb412f0025f3ff97b8617411c424d584ada53f8` (25 test files / 263 tests, build, TypeScript and ESLint passed).
- No schema migration, Staging data write, Auth change, Production change, main merge or Production deployment.


## 2026-12-29 — Staging API integration test and credential incident

- Branch: `integration/salonos-complete-baseline`; code checkpoint: `bdf6aaf1a278103fe9ebe33fe5573191590bbbab`.
- Branch CI run `52560310438` passed: 25 test files / 263 tests, production build, TypeScript and changed-file ESLint.
- Staging API suite in run `52560310655`: **68 passed, 0 failed, 2 skipped**. The skips were email signup and recovery-email delivery because custom SMTP is not configured. Covered Auth password/session behavior, anon/RLS restrictions, salon registration/review, role/membership lifecycle, RPC permissions, tenant isolation, Storage access and upload restrictions.
- Test cleanup reported success. A read-only post-run check confirmed Auth users stayed at 28 and salons at 61; exact test salon rows, test Auth users, test Storage object and test platform-admin row were all zero. Original phone registration-field values/metadata were restored by the script.
- The full browser portion did not run: the Auth settings preflight incorrectly treated `external.phone` as an object although it is a boolean. No Auth setting was changed. The settings parser has been corrected. The phone-role and booking browser scripts also need `STAGING_DATABASE_URL`, which was not present in the current Actions environment.
- **Security incident:** the workflow copied derived Staging credentials to `GITHUB_ENV` without registering them for log masking; the Staging secret API key appeared in the public Actions log. Stop using that key. Owner action required: rotate/revoke the Staging secret key, update GitHub Actions secret `SALONOS_ENV`, delete run `52560310655` logs, and redeploy the Arvan Preview after updating the secret (the deploy workflow consumes the same `SALONOS_ENV`). No key value is recorded here.
- The Staging E2E workflow is now manual-only, requires an explicit `staging_secret_rotated` confirmation, masks derived credentials and supports a separate `STAGING_DATABASE_URL` secret. Do not run it until the owner confirms key rotation.
- No migration, Auth configuration, Production data, main branch or Production deployment was changed.


## 2026-12-29 — Security gate and documentation checkpoint

- Documentation/workflow commit: `1b97c8e1539a5b0d8e38cd913b8edc06ef38ef97`; Branch CI run `52562043689` passed (25 test files / 263 tests, Production Build, TypeScript and ESLint).
- Staging browser workflow changed to manual-only. It requires explicit `staging_secret_rotated` confirmation, masks derived credentials before writing environment variables, reads the phone provider as a boolean and reads the phone-confirmation flag from the Auth settings response. No further Staging browser run is permitted until the key is rotated and GitHub secret updated.
- Outstanding owner action: revoke/rotate the exposed Staging secret key; update GitHub Actions `SALONOS_ENV`; delete Actions run `52560310655` logs; redeploy only the Arvan Preview so it receives the new Staging secret. Add `STAGING_DATABASE_URL` as a GitHub Actions secret if the browser tests using direct SQL are to run.
- No Production, Auth settings, schema migration or main-branch changes.


## 2026-12-30 — نسخه یکپارچه و صورت‌جلسه تحویل

- آخرین HEAD شاخه `integration/salonos-complete-baseline`: `b6c57d117e0dc8cf1f1aac592684af2a433bbe9d`.
- بررسی Branch CI روی HEAD: run `52628242642` موفق؛ 25 فایل تست و 263 تست، Production build، TypeScript و ESLint همگی موفق.
- Staging browser run `52628242657`: 11 مرحله از 12 مرحله بازیابی رمز موفق؛ تنها ارسال ایمیل با HTTP 429 به علت rate limit شکست خورد. لینک بازیابی با مسیر دستی ایجاد شد، فرم reset، ذخیره رمز جدید، ورود با رمز جدید و رد رمز قبلی موفق بودند.
- تأیید شد PR #16 از قبل در شاخه یکپارچه حاضر است. PR #15 نیز از نظر قابلیت داشبورد در شاخه حاضر است؛ نسخه فعلی integration نسبت به شاخه قدیمی‌تر اصلاحات query، دسترسی و refresh را دارد. هیچ جایگزینی با نسخه قدیمی انجام نشد.
- PR #14 و Migration 0019 OTP ادغام نشدند؛ با تصمیم مالک درباره اختیاری ماندن تأیید موبایل تعارض دارند. فایل پیشنهاد 0019_setup_rules.sql اجرا نشده است.
- گزارش تحویل در `docs/RELEASE_HANDOVER.md` افزوده شد. موارد باقیمانده و ریسک‌ها در آن تفکیک شده‌اند.
- مالک ادامه استفاده از کلید Staging فعلی را برای محیط پیش‌انتشار بدون داده حساس پذیرفت؛ این پذیرش به Production/داده واقعی تعمیم ندارد.
- هیچ Migration، Auth setting، SMS provider، داده Production، `main` یا Production deploy تغییر نکرد.


## 2026-12-30 — انتشار نسخه تحویل روی Arvan VPS

- شاخه `preview/salonos-orchid-integration` با fast-forward و expected head از `aff8c130a0a8bd733ace61d1e37e32ac4a411de5` به `5a1455460973409796ca57feba115981438f18c1` منتقل شد.
- Deploy workflow run `52631560534` موفق: Staging Auth preflight، SSH، git reset در `/opt/salonos`، Docker build --no-cache، compose up، health check HTTP 200 و Nginx active.
- Branch CI run `52631560633` موفق: 25 test files / 263 tests، Production build، TypeScript و ESLint.
- URL فعلی: `http://server-a9401436-fa2e-4274-98b0-3e0876880a51.ir-thr-ba1.arvancompute.ir/`; HTTPS هنوز فعال نشده است.
- هیچ Migration، Auth config، داده Production یا تغییر Production انجام نشد.


## 2026-12-30 — پنل مدیریت مرکزی و نقشه راه
- بررسی کد شاخه تحویل: صفحه `/admin`، پرونده `/admin/salons/:salonId` و تنظیم فیلدهای ثبت‌نام `/admin/fields` موجودند. فهرست سالن‌ها کارت وضعیت، فیلتر و جست‌وجو دارد؛ پرونده سالن اطلاعات، مالک/اعضا، مدارک و گردش بررسی را نمایش می‌دهد.
- ورود از `/auth` و احراز دسترسی مدیریتی از RPC سمت سرور `is_platform_admin()` است. هیچ نام کاربری/رمزی در سورس قابل استخراج نیست؛ ADM-01 برای شناسایی حساب مدیر Staging و پذیرش ورود ثبت شد. هیچ رمز یا کلیدی در سند نوشته نشد.
- در مسیرهای فعلی صفحه مستقل فهرست مشتریان مرکزی پیدا نشد؛ دامنه دسترسی مرکزی به مشتریان نیازمند تصمیم حریم خصوصی است. ADM-03 ثبت شد. فهرست مشتریان عملیاتی هر سالن باید از CRM پیشرفته Phase 3 تفکیک شود.
- سند مادر اولویت‌بندی و فازها `docs/PRODUCT_DECISIONS_AND_ROADMAP.md` است؛ وضعیت/اولویت جاری فقط `docs/PROJECT_MASTER_PLAN.md` و چک‌لیست مشتق‌شده `roadmap.md` است. Master Plan و Open Issues به‌روزرسانی شدند.
- هیچ کد اجرایی، Auth، دیتابیس، Migration یا Deploy تغییر نکرد.


## 2026-12-30 — تثبیت نیازمندی پنل مدیریت مرکزی در سند مادر
- سند مادر `docs/PRODUCT_DECISIONS_AND_ROADMAP.md` با الزامات ورود مدیر مرکزی، فهرست سالن‌های در انتظار و تأییدشده، پرونده سالن، audit و مرزبندی دسترسی مشتریان تکمیل شد.
- `roadmap.md` به‌عنوان چک‌لیست مشتق‌شده، آیتم‌های پنل مرکزی را در Phase 0 و Phase 1 قرار داد؛ ترتیب فازها تغییر نکرد.
- `docs/PROJECT_MASTER_PLAN.md` مسیرهای موجود را ثبت کرد: ورود `/auth`، پنل `/admin`، پرونده `/admin/salons/:salonId`، فیلدهای ثبت‌نام `/admin/fields`. سالن‌های pending و فعال در فهرست مرکزی قابل فیلترند.
- credential مدیر از مخزن قابل استخراج نیست و عمداً در Git نوشته نشد؛ ADM-01 برای شناسایی حساب مجاز Staging و تأیید ورود واقعی باقی است.
- صفحه سراسری مشتریان مرکزی در نسخه فعلی وجود ندارد؛ فهرست مشتریان tenant-scoped سالن Phase 1 و CRM کامل Phase 3 تفکیک شدند؛ دسترسی سراسری مدیر به اطلاعات شخصی تا تصویب حریم خصوصی غیرفعال می‌ماند.
- فقط اسناد تغییر کردند؛ کد، Auth، دیتابیس، Migration، Staging و Production دست‌نخورده ماندند.


## 2026-12-30 — Remove Lovable build/runtime coupling (ChatGPT)

- Dedicated branch: `task/remove-lovable-build-dependency`, based on `preview/salonos-orchid-integration`.
- Replaced `@lovable.dev/vite-tanstack-config` with direct `vite`, `@tanstack/react-start/plugin/vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` and `vite-tsconfig-paths` plugins. Preserved the Nitro `node-server` preset and TanStack server entry.
- Removed `@lovable.dev/cloud-auth-js`, the Lovable OAuth button/integration and preview session broker. Mobile/password and legacy email/password sign-in remain; legacy Google sign-in now calls Supabase native OAuth. No Supabase Auth settings were modified.
- Removed Lovable error telemetry, editor metadata, package-manager release-age exceptions and Lovable-specific Supabase setup messages. Updated the Bun lockfile workspace dependency declarations.
- Updated project guide and task register. No database, secret, Production, VPS deployment or protected branch was changed.
- Validation status at this log entry: pending CI/build/typecheck/lint and lockfile frozen-install verification.


## 2026-12-30 — Final validation

- Final application code validated by GitHub Actions run `52645402844` (Branch CI, run 158), commit `b0b638383f96c14258d7a003655356011b4ab0ff`.
- Result: SUCCESS — Bun frozen-lockfile install; 25 test files / 263 tests; production build; TypeScript; ESLint on all 7 changed source files.
- Nitro output verified in CI at `.output/server/index.mjs` and `.output/nitro.json`, matching the existing Dockerfile runtime contract.
- Subsequent commits only updated project documentation and task status; no application source or build configuration changed after the successful run.
- PR #17 remains unmerged and targets `preview/salonos-orchid-integration`; no deployment was triggered.


## 2026-12-30 — Read-only Staging security and migration reconciliation

- Project: `salonos-staging` (`hafrlbsrjbusxciaidjb`, PostgreSQL 17.12, ACTIVE_HEALTHY). No SQL writes, migrations, Auth changes, secret changes, deployments or production access were performed.
- **ARC-004:** compared all 19 SQL files `drizzle/migrations/0000–0018` against the 19 hashes in `drizzle.__drizzle_migrations` using the matching journal timestamps. Result: **19/19 SHA-256 matches; zero mismatches**.
- **SEC-001:** `drizzle.__drizzle_migrations` has RLS disabled, but the `drizzle` schema has no USAGE for `anon` or `authenticated`, neither role has SELECT privilege on the ledger table, and the table ACL lists only `postgres`. No public-schema views were found. No Data API exposure was demonstrated; no privilege or RLS change was made.
- **RLS overview:** all 23 ordinary tables in `public` have RLS enabled. No anon INSERT/UPDATE/DELETE policies were found. Public read policies are limited to intended published salon/catalog data; tenant-facing authenticated policies use salon membership / manager / front-desk checks.
- **SEC-002 inventory:** 58 public SECURITY DEFINER functions: 4 executable by anon (busy intervals, salon closures, public-salon boolean and approved public details), 44 executable by authenticated, and 10 limited to service-role/internal paths. All 58 have a fixed `search_path`. Four mutable-search-path functions are SECURITY INVOKER, not SECURITY DEFINER. Leaked Password Protection remains disabled and requires a separate owner decision.
- **Confirmed follow-up:** `public.is_own_specialist(_salon,_specialist)` checks email equality but does not require `salon_members.status = 'active'` or use `member_is_me`. It is referenced by SELECT policies on `specialist_services`, `time_off`, `work_days`, and `work_hours`. A former/invited specialist may therefore retain read access to their associated scheduling data. SEC-002 remains In Progress. No code or database fix was applied; a scoped fix requires owner approval.


## 2026-12-30 — SEC-002 remediation prepared (no paid test branch)

- Owner confirmed proceeding without provisioning a paid Supabase database branch; no international payment or new subscription is required.
- Created migration `drizzle/migrations/0019_active_specialist_read_access.sql` on `task/sec-002-active-specialist-access`. It keeps the existing `is_own_specialist(uuid, uuid)` signature, SECURITY DEFINER mode, fixed `search_path`, and existing ACL while requiring `salon_members.status = 'active'` and calling `member_is_me(m.user_id, m.email)`.
- Registered migration 0019 in Drizzle journal. It has NOT been executed against Staging or Production. No DB writes, deployments, Auth/SMS settings, or secrets changed.
- Opened draft PR #18 targeting `preview/salonos-orchid-integration`; `main` is untouched. PR: https://github.com/jabery123/glowtime-matchmaker/pull/18
- SEC-002 task row updated to show migration prepared and database role/RLS verification still pending. Paid Supabase branch was explicitly skipped per owner direction.
- Remaining verification: execute migration and role/RLS regression checks only through the already available project workflow when the owner authorizes that specific database operation; until then the migration remains un-applied. Concurrency tests will be designed to run against an isolated local PostgreSQL instance or existing no-cost test harness, not a paid Supabase branch.

## 2026-12-31 — Hark: Phase 3 CRM customer foundation

- Branch `task/phase3-crm-customer-foundation` from `preview/salonos-orchid-integration` (27e9443).
- Found: no customer table; customers only as `bookings.customer_phone` / `customer_user_id`; front
  desk access exists (0018 `is_salon_front_desk`); last migration on preview 0018.
- Added migration `0019_crm_customer_foundation.sql` (+ journal idx 19), NOT applied anywhere:
  `salon_customers`, `crm_phone_key`, booking triggers, `salon_customer_list`,
  `salon_customer_visits`, `salon_customer_notes` with RLS. Server layer `crm.server.ts` /
  `crm.functions.ts`; `types.ts` regenerated with postgres-meta from a local DB at 0019 (additions only).
- Tests run: PGlite check-0019 48/48; local API check (GoTrue + PostgREST + Postgres 17) 23/23;
  Vitest 26 files / 272 tests (new crm-server 9); ESLint on new files 0; build ok; tsc 0 after build.
- Note: PR #18 also prepares a `0019_*`; whichever merges second must be renumbered (journal idx).
- Pre-existing: preview's committed `routeTree.gen.ts` lacks the walk-in route, so `tsc` on a clean
  checkout fails until `vite build` regenerates it (not changed here).

## 2026-12-31 — Hark — یکپارچه‌سازی و پاک‌سازی مخزن (`integration/salonos-clean-consolidated`)

- مبنا: `preview/salonos-orchid-integration` @ `27e9443` (بازخوانی مستقیم از GitHub پیش از شروع).
- ادغام PR #18 (SEC-002، Migration 0019) و PR #19 (CRM). شماره CRM به 0020 تغییر کرد؛ journal: idx 19 SEC-002، idx 20 CRM. تعارض 0019 برطرف شد. هیچ Migration روی Staging/Production اعمال نشد.
- CRM: صفحات «مشتریان سالن» و «پرونده مشتری» (سوابق از رزرو واقعی + یادداشت خصوصی) ساخته شد؛ همه پشت پرچم مرکزی `crm` در `src/lib/features.ts`، پیش‌فرض خاموش. وقتی خاموش است Server Functionها پاسخ «بدون دسترسی» می‌دهند.
- SEC-002: چک PGlite جدید `check-0019.mjs` (۱۳ مورد). پیش از 0019: متخصص حذف‌شده و دعوت‌شده (تطبیق ایمیل) زمان مرخصی را می‌دیدند و متخصص فعالِ فقط‌موبایل نمی‌دید؛ پس از 0019 فقط عضویت فعال.
- PR #15: کد در Preview (نسخه جدیدتر) موجود؛ پیشنهاد افق رزرو/حداقل فاصله به `docs/schema-proposals/proposal-booking-horizon-and-lead.sql` منتقل شد.
- PR #14: ادغام نشد؛ قطعات قابل استفاده و دلیل در سند مادر بند 0.5 ثبت شد.
- اسناد شاخه‌های release/integration تطبیق شد (نگاشت شناسه‌های ADM در OPEN_ISSUES).
- CI: triggerها به Preview، `integration/**`، `task/**` و PR به Preview؛ چک‌های PGlite 0018/0019/0020 اضافه شد.
- پاک‌سازی کد: حذف `getMySalons`/`listManagedSalons` بی‌مصرف؛ `STATUS_LABEL` مشترک؛ `routeTree.gen.ts` بازتولید شد (رفع مشکل tsc روی نسخه تازه).
- نتایج محلی: tsc 0 خطا؛ Vitest ۲۷ فایل / ۲۷۵ تست موفق؛ ESLint فایل‌های تغییرکرده 0؛ vite build موفق؛ PGlite check-0018 ۳۰/۳۰، check-0019 ۱۳/۱۳، check-0020 ۴۸/۴۸ (پس از رفع ترتیب «آخرین نام» در backfill وقتی created_at برابر است؛ خطای تصادفی CI run 52877533232)؛ API محلی (GoTrue v2.200.0 + PostgREST + Postgres 17، زنجیره 0000–0020) check-0020-api ۲۳/۲۳. تست مرورگر صفحات CRM اجرا نشده است.
- پاک‌سازی GitHub: PR نهایی #20 (Draft، مقصد Preview). PRهای #1–#13، #15، #18، #19 با توضیح بسته شدند. ۱۷ شاخه پس از ساخت Tag `archive/branch/<نام>` حذف شدند؛ ۱۴ شاخه باقی ماند (فهرست در سند مادر بند 0.1). `main` دست نخورد.


## 2027-01-01 — Operating system, product logic and integration control

- مالک محصول نقش اختصاصی ChatGPT را به‌عنوان Technical Integration Lead / Release Gatekeeper / Hands-on Fixer برای SalonOS تثبیت کرد؛ این نقش به سایر AIها تعمیم داده نمی‌شود.
- شاخه مستندات docs/salonos-operating-system-2027-01-01 از integration/phase1-pr22-pr23 @ 0c35cf54b0fff0b42cc322f2fcd10dfd64caaa2e ساخته شد.
- backup جدید backup/2027-01-01-pr24-head از همان SHA ساخته شد.
- اسناد جدید: docs/CHATGPT_OPERATING_PROTOCOL.md، docs/PRODUCT_LOGIC_SPEC.md، docs/INTEGRATION_STATUS.md، docs/BRANCH_DISPOSITION.md، docs/DECISIONS_LOG.md، docs/CHATGPT_HANDOFF.md.
- AGENTS.md و docs/PROJECT_GUIDE.md برای مرجع‌خوانی اختصاصی ChatGPT و جلوگیری از تعمیم نقش به سایر AIها به‌روزرسانی شدند.
- Master Plan اصلاح شد: مرجع یکپارچه‌سازی 0c35cf54، Preview base e6b41a0، PR #24 ده commit جلو و صفر عقب. ادغام/استقرار انجام نشده است.
- GitHub Actions run 53002332429 روی HEAD 0c35cf54 شکست خورد: Vitest و Build موفق؛ TypeScript در src/lib/registration.server.ts(35,25) خطای TS2322 برای review_required؛ PGlite و ESLint skip شدند.
- فهرست 20 شاخه اولیه و backup جدید در docs/BRANCH_DISPOSITION.md ثبت شد. حذف شاخه‌ها هنوز انجام نشده؛ ابتدا محتوای یکتا و PRهای مرتبط باید تعیین تکلیف شوند.
- وضعیت Staging/Production و commit runtime VPS در این مأموریت تغییر/تأیید نشده‌اند.
- تصمیم محصول: تعارض منابع رزرو از محدودیت استفاده مشتری جداست؛ رزرو برای دیگران و سیاست ضدسوءاستفاده تا تعیین مدل رزروکننده/دریافت‌کننده و تصمیم مالک باز می‌ماند.


## 2027-01-01 — PR #25 and branch disposition follow-up

- PR #25 created: docs-only Draft PR from docs/salonos-operating-system-2027-01-01 to integration/phase1-pr22-pr23; latest observed head ac7c7b8c; 29 commits, 13 files; GitHub reports mergeable=true at this check.
- Branch review refined: main is the default branch and is 12 ahead/217 behind the integration baseline; project-initialization is one commit ahead of main and its only unique file is docs/recovery/BRANCH_STATE.md. The deploy/arvan-vps Dockerfile/workflow are older/different from the versions in Preview; qa branch-ci is older than current integration workflow. No branch deletion was executed.
- GitHub tools available in this session do not expose delete-ref or tag creation. Branch deletion is therefore recorded as pending; do not claim that any branch has been deleted. Branches with unique assets remain preserved until a deletion-capable connection or owner/admin action is available.
