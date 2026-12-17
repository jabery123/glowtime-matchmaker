# Primio — Stage 01 Project Review

**Source:** User-provided report, received 2026-12-17  
**Scope claimed by reviewer:** Public repository source and documentation; no GitHub write access, no test execution, no interactive browser testing.  
**Status:** Archived as an external review, not accepted as authoritative without source verification.

## Product and architecture understood

- SalonOS / Glowtime Matchmaker is a Persian, RTL, Jalali-calendar, Toman-priced multi-salon booking platform.
- Domain structure: salons → lines → services; specialists offer services through specialist-service records.
- Customer booking supports multiple services and specialists, optional specialist selection, and simultaneous services under salon/service/specialist rules.
- The pure scheduling engine is `src/lib/scheduling/engine.ts`; server functions load data and call it.
- Customer booking flow: `/salon/:slug` → catalog → suggestions → customer details → server revalidation → database booking function.
- Stack identified: TanStack Start, React, TypeScript strict, TanStack Query, Zod, Supabase/PostgreSQL, Drizzle migrations, Bun, Cloudflare Workers.

## Reviewer-reported implemented areas

- Salon listing and public booking.
- Scheduling engine and suggestion ranking.
- Manager sign-in and salon settings.
- Daily bookings and status changes.
- Specialist-specific service price, duration and cleanup.
- Management of lines, services, specialists and their service assignments.

Some management screens were described as implemented/typechecked but not yet exercised by a real signed-in manager.

## Findings raised by Primio

| Finding | Reviewer assessment | Verification status in this repository review |
|---|---|---|
| Five-service server limit is not reflected in the UI | Confirmed by reviewer | Confirmed against current `main`: Zod schemas use `.max(5)`; `toggleService` has no matching cap. |
| 30-minute search anchors may skip valid 15-minute starts | Confirmed by reviewer | Code path confirmed; exact user-visible impact requires targeted tests against the current engine. |
| Lead-time arithmetic can cross midnight without normalizing day/minute | Confirmed by reviewer | Search path uses `now.minute + LEAD_TIME_MIN`; cross-day behavior needs a dedicated test and careful correction. |
| Final booking validation uses a weaker not-before value than search | Confirmed by reviewer | Confirmed against current `main`: search adds 30 minutes; `placeBooking` passes `now` to `validatePlan`. |
| `cleanup: 0` is hardcoded in catalog UI | Reported | Re-check the current catalog route before implementation. |
| SQL behavior for time off and anonymous catalog access | Not confirmed | Requires reviewing the actual migrations/policies and live database behavior. |

## Other recommendations from Primio

- Centralize the maximum requested-service count and give the UI a clear Persian limit message.
- Add tests for 15-minute slot grids, midnight lead-time rollover and final booking revalidation.
- Keep scheduling rules in the pure engine.
- Consider a shared public-plan projection so private durations/cleanup details never reach the browser.
- Add operational capabilities in dependency order: working hours, time off/closures, salon profile, front-desk booking, rescheduling, calendar, customer records, roles, reporting, SMS and deposit/payment.

## Limits explicitly disclosed by Primio

- Could not write to this repository, create branches or open pull requests.
- Could not install dependencies or run Bun/Vitest/build.
- Could not interactively test the manager panel or Google sign-in.
- Offered code/diffs and test recommendations only.

## Review disposition

Use Primio as a useful static-review source. Do not treat its runtime, SQL, security or performance claims as verified unless independently tested.