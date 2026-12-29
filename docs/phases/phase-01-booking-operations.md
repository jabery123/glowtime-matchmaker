# Phase 1 — Booking operations

## Scope

- Final customer confirmation before any booking write.
- Up to six services per visit, for guest and signed-in customer paths.
- Respect the salon's actual 15- or 30-minute scheduling grid.
- Owner, manager and receptionist can record a walk-in or phone booking for their own salon; platform admins retain support access.

## Implementation

- `BookingFlow` opens a confirmation dialog before calling the booking mutation. It shows salon, Jalali date, each service, assigned specialist (including the customer's “no preference” choice), start times (end times when durations are visible), per-service prices, total, customer identity and the configured account-cancellation cutoff. Signed-in bookings display the mobile number from the account profile. Guest bookings are told to contact the salon for cancellation. The write still uses the existing guest or customer server function only after explicit confirmation.
- `MAX_BOOKING_SERVICES = 6` is shared by guest and signed-in booking validators. Search and server-side revalidation use the same engine; no direct table insert was introduced.
- The engine scans by `data.step`, so a 15-minute salon exposes quarter-hour starts and a 30-minute salon retains its existing half-hour grid. The permutation budget is 720, which covers all 6! service orders.
- `/panel/$slug/walk-in` records an in-person or phone booking. `createDeskBooking` requires a verified Supabase session, resolves the salon by slug, checks `my_salon_role` and `is_platform_admin` on the server, and permits only owner, manager, receptionist or platform admin. It then calls the same `placeBooking` revalidation and `create_booking` RPC as the guest flow. The daily bookings page links to this route.

## Data and safety boundaries

- No migration or database schema change.
- No direct insert into `bookings` or `booking_items`; writes continue through `create_booking` after `validatePlan`.
- No staging or production database changes, no Auth configuration changes, no SMS, no deposit/payment, no CRM, and no merge/deploy as part of the implementation task.
- The front-desk flow stores the customer name and mobile as a guest-style booking; automatic recognition/linking of an existing customer is not included in this task. The confirmation dialog also shows the configured cancellation cutoff.

## Validation status

- Base44 authored the original tests but did not execute them.
- ChatGPT review added a regression test proving six services are accepted and seven are rejected for signed-in customers as well as guests.
- **GitHub Actions run 96** (commit `308739e`): Vitest 24/24 files, 249/249 tests passed; production build passed; `tsc --noEmit` passed; ESLint passed for all 9 changed source files. [Run details](https://github.com/jabery123/glowtime-matchmaker/actions/runs/52525141491).
- Actual browser acceptance, live role/RLS tests and database-level concurrent booking tests remain unperformed and must be part of Staging acceptance before production release.
