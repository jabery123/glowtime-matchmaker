# Base44 — Stage 01 Project Review

**Source:** User-provided report, received 2026-12-17  
**Scope claimed by reviewer:** Clone/read of the public repository (127 files), static review and public-page fetch. No dependency installation, test execution, interactive browser session, GitHub write access or PR creation.  
**Status:** Archived as an external review, not accepted as authoritative without source verification.

## Product and architecture understood

- SalonOS / Glowtime Matchmaker is a multi-tenant beauty-salon booking platform for Iran.
- Persian RTL interface, Jalali dates and Toman prices.
- Data model centers on salons, lines, services, specialists, specialist-service offers, work hours, time off, bookings and booking items.
- Multi-service / multi-specialist booking supports parallel services under salon, service, zone and specialist rules.
- Scheduling logic is intended to remain pure in `src/lib/scheduling/engine.ts`.
- Stack: TanStack Start v1, React 19, TanStack Router, Vite, TypeScript strict, Bun, Supabase/PostgreSQL, Drizzle and Cloudflare Workers.

## Reviewer-reported implemented areas

- Salon directory and public booking.
- Smart multi-service booking and server-side booking validation.
- Manager social sign-in.
- Salon settings.
- Daily bookings and status updates.
- Specialist-specific price, duration and cleanup.
- Catalog management for lines, services, specialists and assignments.

The reviewer distinguished code that exists from management screens that had not been exercised by a real manager.

## Findings raised by Base44

| ID | Finding | Current disposition |
|---|---|---|
| B1 | Private service durations/cleanup values may leak through `searchSuggestions` | Confirmed against current `main`: server returns `suggest(plans)` without a public projection. |
| B2 | Search applies 30-minute lead time but final validation receives only `now` | Confirmed against current `main`. |
| B3 | Database `set_booking_status` appears to allow transitions that the TypeScript transition map rejects | SQL function and application guard are separate; verify the exact transition matrix before designing a database correction. |
| B4 | `.env` may be committed and is not ignored by `.gitignore` | `.gitignore` currently lacks an explicit `.env` rule. Whether a file is tracked and whether it contains a secret remain unverified; do not print or expose its contents. |
| B5 | Whole-salon closures are not represented by the current specialist-specific time-off model | Architectural issue to solve with a deliberate schema decision, not an ad hoc UI workaround. |
| B6 | No in-product workflow to create a new salon and invite its first manager | Consistent with the current roadmap; verify against current routes and database policies before implementation. |
| B7 | No manager UI/write path for weekly specialist hours and time off | Consistent with the current roadmap. |
| B8 | Public booking creation may lack rate limiting / abuse controls | Important security/product concern; inspect deployment capabilities and choose a durable server-side strategy. |
| B9 | Scheduling search may be computationally expensive at scale | Hypothesis only; benchmark representative workloads before optimizing. |
| B10 | Server-only dependency may enter the browser bundle through imports from `booking.functions.ts` | Unverified hypothesis; inspect production build output before changing module boundaries. |
| B11 | Manager identity relies on JWT email; future password auth would require verified-email enforcement | Future-proofing recommendation; current social-only auth context matters. |

## Quality assessment from Base44

The reviewer praised:
- Strict TypeScript settings and precise domain types.
- Separation between UI, validated server functions, server data access and pure scheduling engine.
- Database-enforced tenant isolation and booking conflict constraints.
- Snapshotting price/time on bookings.
- Persian RTL and mobile layout.

The review's overall conclusion was that the main gap is operational/product completeness rather than a fundamentally poor technical foundation.

## Proposed development phases

1. **Salon can onboard itself:** specialist working hours, specialist time off, whole-salon closures, salon profile, salon creation and manager invitation.
2. **Abuse prevention and booking integrity:** rate limits, phone/IP controls, consistent lead time, private-duration projection, secret hygiene.
3. **Front desk:** manual booking, reschedule, specialist calendar and customer records.
4. **Roles and platform operations:** owner/manager/receptionist/specialist roles, platform admin, audit log.
5. **Growth:** deposit/payment, SMS, finance reports and mobile app after operational foundations.

## Suggested first experiment

Implement a public-safe suggestion projection so that when a salon hides durations, private `end` and `busyEnd` values do not reach the customer browser. Preserve only the information the UI genuinely needs, including a safe parallel-services indicator. Add unit tests.

## Limits explicitly disclosed by Base44

- Could read/clone the public repository but could not write to this repository or create branches.
- Could not install dependencies or execute Bun/Vitest/build.
- Could fetch public pages but could not click through manager flows or authenticate.
- Offered a complete patch/diff and test instructions rather than claiming execution.

## Review disposition

Treat static findings as hypotheses until checked against current source. Treat performance, bundle-leak and live security claims as unverified until measured or exercised.