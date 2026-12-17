# AI Development Work Log

This file is the hand-off record for AI agents and human contributors. Read it before starting a task.
Do not repeat a full architecture or security audit unless the assigned task specifically requires it.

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
- Preserve the existing architecture and database rules. Do not edit Lovable-managed migrations or generated files manually.
- Add focused tests and run the relevant test, build, and lint commands when an execution environment is available.
- If direct repository editing is unavailable, return a complete patch/diff; do not claim changes were committed.
- Report changed files, behavior before/after, tests actually run and their results, and remaining work.
- Update this log and the project guide when a task changes project behavior or architecture.
