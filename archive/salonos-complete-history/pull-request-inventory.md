# Pull request inventory

Captured from GitHub on 2026-12-29. PRs #1–#15 are open Drafts. PR #16 is closed and merged by squash into `preview/salonos-orchid-integration` at `b6fe55464887d7f9eb999bec4eaa53edb1e11f7e`. An open PR may still have its feature integrated through a later branch; PR state is not proof of code absence.

| PR | Title / mission | Source → target | Commits | Files (+ / -) | State |
|---:|---|---|---:|---:|---|
| 1 | Public duration privacy projection | fix/public-duration-leak → main | 15 | 7 (+157/-17) | Open Draft; tests not run on PR head |
| 2 | Specialist self-service v2; proposal 0006 | hark/specialist-self-service → fix/public-duration-leak | 3 | 23 (+4644/-46) | Open Draft; 63 Vitest, 83 PGlite reported |
| 3 | Salon registration, membership and central review; 0007/0008 | hark/registration-onboarding → hark/specialist-self-service | 5 | 30 (+5193/-145) | Open Draft; 84 Vitest and PGlite checks reported |
| 4 | Customer accounts and booking; 0009 | hark/customer-booking → hark/registration-onboarding | 9 | 17 (+1418/-101) | Open Draft; initial 99 tests, post-review correction not rerun |
| 5 | Salon operating hours, closures and holidays; 0010 | hark/salon-operating-schedule → hark/customer-booking | 2 | 16 (+1481/-2) | Open Draft; 114 tests and PGlite checks reported |
| 6 | Password recovery/change | hark/account-password-recovery → hark/salon-operating-schedule | 7 | 12 (+1184/-3) | Open Draft; 140 tests reported; legacy email flow |
| 7 | Membership lifecycle, roles, history, last-owner guard; 0011 | hark/membership-lifecycle → hark/account-password-recovery | 3 | 15 (+2576/-46) | Open Draft; 161 tests, PGlite 117 and PostgreSQL concurrency 124 reported |
| 8 | Admin registration field management; 0012 | chatgpt/salon-registration-management → hark/membership-lifecycle | 4 | 20 (+3843/-12) | Open Draft; 213 tests, PGlite 297 and PostgreSQL 312 reported |
| 9 | Staging migration port 0009–0017 and privilege/storage fixes | hark/staging-migrations → main | 1 | 14 (+2669/-0) | Open Draft; Staging-only; 68 pass / 0 fail / 2 skipped reported |
| 10 | Integration of PRs #1–#8 on 0000–0017 path | integration/feature-stack-staging-0017 → hark/staging-migrations | 58 | 66 (+14225/-228) | Open Draft; 216 tests reported before latest hardening; ancestor of preview |
| 11 | Nitro/Docker/Arvan deployment preparation | deploy/arvan-vps → mvp/launch-readiness | 14 | 6 (+111/-11) | Open Draft; superseded by current preview deploy workflow |
| 12 | Mobile + password sign-in and role workspaces | hark/phone-auth-role-panels → mvp/launch-readiness | 2 | 51 (+2919/-361) | Open Draft; 239 tests and 33/33 Staging browser checks reported; OTP not required in test phase |
| 13 | Orchid preview integration: Hark auth + Base44 homepage + Arvan | preview/salonos-orchid-integration → mvp/launch-readiness | 78 | 89 (+5850/-640) | Open Draft; current preview branch; latest CI and preview deploy pass |
| 14 | Mobile identity, OTP and legacy account migration; 0019 | task/mobile-identity-otp-migration → fix/mobile-identity-copy-and-docs | 15 | 66 (+4957/-2671) | Open Draft; 0019 unapplied; local Supabase stand-in tests reported; policy conflict |
| 15 | Salon setup progress dashboard | base44/phase1-setup-operations → preview/salonos-orchid-integration | 9 | 10 (+887/-1) | Open Draft; no CI; author reports tests not executed; proposal 0019_setup_rules only |
| 16 | Booking confirmation, six-service cap, walk-in/phone booking | base44/phase1-booking-operations → preview/salonos-orchid-integration | 18 | 13 (+845/-20) | Closed/Merged 2026-12-29; squash commit b6fe554; CI passed |

## Review conclusions

1. PRs #1–#8 are not individually merged, but their feature work is present in PR #10's integrated stack and the current preview ancestry. Do not re-import their patches wholesale.
2. PR #9's migrations 0009–0017 are the active ported chain, not the original 0007–0012 numbering from Hark's feature branch.
3. PR #12's mobile/password approach matches the current non-blocking phone-confirmation policy better than PR #14's strict gate.
4. PR #14 is valuable as an OTP/security/legacy-migration research candidate, but cannot be merged as-is under the current owner rule.
5. PR #15 is valuable and mostly read-only over existing schema; it needs tests and a review of its setup-completion rules before integration.
6. PR #16 is already in preview history; do not merge or cherry-pick its source branch again.
