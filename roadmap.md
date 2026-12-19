# Roadmap

Phased and ordered by dependency: each phase only needs the phases above it, so nothing has to be
rebuilt later. Work top to bottom; inside a phase, top to bottom. Tick an item only when it has
been exercised in the running app. Background: `docs/PROJECT_GUIDE.md`.

## Foundations that every later phase reuses (already in place, do not replace)

- One pure scheduling engine (`src/lib/scheduling/engine.ts`) used by customer booking, and later by
  manual booking, reschedule and the waiting list.
- Every salon-owned row carries `salon_id`; access is decided in the database by one function
  (`is_salon_manager`) reading `salon_members.role`. New roles are new values of `role`, not new tables.
- A booking stores its own price and times, so later price or duration edits never alter history.
- Panel pattern for every new management screen: route in `src/routes/_authenticated/` ->
  `panel.functions.ts` (zod) -> `panel.server.ts` (`managedSalon` check, caller's own database client)
  -> row-level security. Limits live in a small tested rule file (like `offer-rules.ts`).
- Things are switched off (`is_active = false`), never deleted, once a booking may refer to them.

## Staging (2026-12-19)
- Real Supabase staging project with production data restored; migrations 0009-0017 applied there and checked
  with real Auth, PostgREST and Storage requests. Next: connect a staging build of the app, custom SMTP.

## Phase 0: Core booking (done)

- [x] Smart booking engine with the simultaneous-services rule, tested
- [x] Customer booking page (services, specialist choice, day, suggestions, booking)
- [x] Salon manager sign-in (Google, Lovable) and settings screen
- [x] Per-salon choices: simultaneous services per salon / service / specialist; durations shown or hidden
- [x] Panel: daily list of visits with status changes; cancelling frees the time
- [x] Panel: each specialist's duration, cleanup and price per service

## Phase 1: A salon can set itself up without us

- [ ] Panel: lines and services (add, rename, zone, order, switch off) — built, awaiting the owner's check in the app
- [ ] Panel: specialists (add, rename, title, switch off) and which services each one offers — built, awaiting the owner's check in the app
- [ ] Panel: weekly working hours per specialist
- [ ] Panel: time off per specialist and closures of the whole salon (holidays)
- [ ] Panel: salon profile (name, city, address, phone, time grid step)

## Phase 2: Front desk

- [ ] Manual booking by the salon (phone and walk-in customers), using the same engine
- [ ] Move a visit to another time or specialist (reschedule)
- [ ] Day calendar per specialist (columns), next to the list
- [ ] Customer file per salon: visit history, private note, no-show count

## Phase 3: Access levels and platform management

- [ ] Roles inside a salon: owner, manager, receptionist, specialist (specialist sees only own calendar)
- [ ] Salon owner invites and removes staff by email
- [ ] Platform admin panel: create, approve, suspend salons; see all salons and totals
- [ ] Audit log of sensitive actions (status changes, price edits, role changes)
- [ ] Security review of every table's access rules, plus the automated security scan

## Phase 4: Customer account

- [ ] Customer sees own visits by tracking code + phone (before SMS exists)
- [ ] Cancel and reschedule own visit, under each salon's cancellation rule (hours before, limit)
- [ ] Customer sign-in and "my visits" (moves to phone + SMS code in Phase 8)

## Phase 5: Showcase and trust

- [ ] Salon photos and logo; specialist photo and portfolio (work samples)
- [ ] Ratings and reviews for salon and specialist, only after a completed visit; salon may reply;
      platform admin may hide abusive ones
- [ ] Salon list: search and filter by city, service, rating

## Phase 6: Smarter scheduling

- [ ] Service order rules (e.g. color before cut) and processing gaps (specialist free while color sets)
- [ ] Chair / room capacity
- [ ] Waiting list: offer a freed time to waiting customers

## Phase 7: Money and reports

- [ ] Reports: income per day / line / specialist, occupancy, no-show rate
- [ ] Specialist share (commission) per service
- [ ] Discounts and discount codes; service packages

## Phase 8: Communication

- [ ] In-app notifications for the salon (new, cancelled, changed visit)
- [ ] Support tickets between a salon and the platform
- [ ] Messages between customer and salon about a visit

## Phase 9: Launch (deferred on purpose)

- [ ] SMS: sign-in code, confirmation, reminder, cancellation
- [ ] Online payment / deposit; refund under the cancellation rule
- [ ] Salon subscription plans and billing for the platform
- [ ] Legal pages, search-engine setup, installable app, error monitoring, backup check


## Current isolated-draft integration checkpoint — 2026-12-17

- [x] Read Hark PR #2 and its exact head; preserve original implementation and existing migration 0006.
- [x] Query draft and production: specialist proposal absent in both; apply adapted 0007/0008 to draft only.
- [x] Regenerate actual types through migration tool; remove temporary wrapper dependency; preserve server-side public suggestion privacy.
- [x] Typecheck and 65 focused/existing Vitest tests passed.
- [x] `bun run build` passed; recorded the actual result in the guide.
- [ ] Exercise staff, specialist (all tabs), catalog and prices in the browser with invented manager/specialist accounts.
- [ ] Exercise real draft RLS/permissions across two salons; compare old booking prices/times before and after edits.
- [ ] Adapt the archived SQL checker to the recorded migrations before running it (avoid duplicate proposal execution).
- [ ] Finish future identity/owner-creation/publication-state assessment if further decisions are required; no registration product screens in this mission.

Remaining validation waits for available credits. Do not accept or merge PR #2 based on this partial checkpoint. Draft data never transfers to the app.
