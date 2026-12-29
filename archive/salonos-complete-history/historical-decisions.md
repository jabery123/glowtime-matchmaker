# Historical and current owner decisions

This file preserves decision provenance. If an older branch or document conflicts with the owner's explicit instructions in the 2026-12-29 mission, the current mission controls.

## Current binding decisions (2026-12-29)

1. OTP infrastructure may be prepared, but phone verification is **not mandatory** until the real SMS provider/panel is connected. Owner, central admin, specialist, receptionist and customer must not be locked out because the phone is unverified. Operational access must not depend on SMS.
2. Guest booking remains available without account creation, sign-in or SMS confirmation. Capacity validation and booking writes remain atomic. A successful deposit becomes a final-booking condition only in the payment phase and according to salon rules.
3. Before any booking write, show an explicit final confirmation containing salon, services, assigned specialist per service (or no preference), date/time, total duration where available, per-service and total price, customer details, and applicable deposit/cancellation terms. No booking before explicit confirmation.
4. Specialist busy time equals service duration plus the cleanup configured for that exact specialist/service pair. The next booking may start at that exact busy_end. Start-time precision is one minute; fixed 15/30-minute anchors must not reject a valid start.
5. Keep tenant isolation, server-side authorization, RLS, atomic capacity protection, and booking conflict prevention.
6. No Production changes, no Staging migrations, no Auth/SMS setting changes, no merge to main, no Production deploy, no deletion/rewriting of historical refs. Read-only Staging inspection and isolated local/preview tests are allowed.
7. The current integration branch may be created and committed under this mission's explicit authorization. Keep the source preview branch and main unchanged.
8. No new product feature work for feature count; collect and validate existing assets first.

## Earlier decisions retained where compatible

- GitHub is the source of truth; Lovable is not a required editor, migration owner or deployment dependency.
- Product is a multi-tenant Persian RTL salon scheduling SaaS; initial rollout targets real salons and one shared calendar/booking engine.
- Salon registration is self-service, with central admin review before public activation.
- Staff membership is separate from account identity; one account can hold different roles across salons. Invitation is not ownership transfer.
- Specialist public marketplace is a later phase and never blocks salon onboarding.
- Staging project `hafrlbsrjbusxciaidjb` is separate from Production.

## Historical conflicts to resolve in master plan

- `AGENTS.md` and 2026-12-28 docs say verified mobile is the mandatory central identity. Current 2026-12-29 owner instruction supersedes mandatory verification until SMS is actually connected.
- PR #14's `requireVerifiedMobile` middleware and migration 0019 enforce verified mobile on operational server functions. Do not merge as-is.
- The Phase 1 spec says a verified mobile is required before activation; update this requirement to non-blocking verification until SMS provider activation.
- The current scheduling engine and tests still use 15/30-minute step validation. Current owner decision supersedes that behavior.
- The current legacy root roadmap describes seven phases; this mission defines the core sequence Phase 0–3. Preserve already approved later phases 4–7 as future expansion after the core sequence, without changing their order or making them Phase 1 blockers.
