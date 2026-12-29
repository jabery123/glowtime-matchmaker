# Branch inventory

Captured from GitHub on 2026-12-29. Comparison column is **unique commits in branch / commits missing from branch**, relative to `preview/salonos-orchid-integration` at `aff8c130a0a8bd733ace61d1e37e32ac4a411de5`. A zero ahead count means the branch head is an ancestor of the preview head; it does not prove every feature was tested or remains correct. Squash-merged PR #16 is the exception: its source branch retains a separate history, while the squash commit is in preview history.

| Branch | Head SHA | Last commit (UTC) | Ahead / behind | PR |
|---|---|---|---:|---:|
| `base44/phase1-booking-operations` | `c5ff6efdf6` | 2026-12-29T12:56:48Z | 18/5 | #16 |
| `base44/phase1-setup-operations` | `bceb5ce50e` | 2026-12-29T12:18:56Z | 9/5 | #15 |
| `base44/salonos-homepage` | `b3b2d255e9` | 2026-12-26T18:33:38Z | 1/78 | — |
| `chatgpt/salon-registration-management` | `4d15e7b448` | 2026-12-18T21:22:19Z | 0/96 | #8 |
| `chatgpt-access-test-2026-12-16` | `39f2f1d708` | 2026-12-15T22:52:48Z | 2/145 | — |
| `deploy/arvan-vps` | `3882ac1e0d` | 2026-12-26T08:43:53Z | 14/78 | #11 |
| `docs/ai-foundation-2026-12` | `12161e81b4` | 2026-12-11T13:19:49Z | 0/150 | — |
| `experiment/ai-comparison-archive` | `6ca3d6ff68` | 2026-12-17T12:32:58Z | 13/144 | — |
| `fix/mobile-identity-copy-and-docs` | `ba96d3eae8` | 2026-12-27T21:36:54Z | 4/5 | #14 |
| `fix/public-duration-leak` | `c23dfc320b` | 2026-12-17T12:50:20Z | 0/129 | #1 |
| `hark/account-password-recovery` | `0ce46ed87b` | 2026-12-18T17:09:26Z | 0/103 | #6 |
| `hark/customer-booking` | `1247b0f860` | 2026-12-18T15:34:13Z | 0/112 | #4 |
| `hark/membership-lifecycle` | `ff48f04473` | 2026-12-18T17:57:20Z | 0/100 | #7 |
| `hark/phone-auth-role-panels` | `a60e119232` | 2026-12-26T17:22:57Z | 0/76 | #12 |
| `hark/registration-onboarding` | `6736d07ff5` | 2026-12-18T13:02:19Z | 0/121 | #3 |
| `hark/salon-operating-schedule` | `bd59f4e3cc` | 2026-12-18T13:44:44Z | 0/110 | #5 |
| `hark/specialist-self-service` | `0a52e1ebd3` | 2026-12-17T16:55:03Z | 0/126 | #2 |
| `hark/staging-migrations` | `edbfac712e` | 2026-12-19T16:23:31Z | 0/140 | #9 |
| `integration/feature-stack-staging-0017` | `19e14eb8b3` | 2026-12-19T23:59:50Z | 0/82 | #10 |
| `main` | `4244136a7d` | 2026-12-26T08:43:55Z | 12/141 | — |
| `mvp/launch-readiness` | `0cd9a3e9ac` | 2026-12-20T02:51:38Z | 0/78 | #13 |
| `preview/salonos-orchid-integration` | `aff8c130a0` | 2026-12-29T13:45:24Z | 0/0 | #13 |
| `qa/staging-contract-ci-2026-12-20` | `9bfc6f12ab` | 2026-12-20T00:16:40Z | 4/82 | — |
| `task/mobile-identity-otp-migration` | `615276db3c` | 2026-12-27T23:15:53Z | 19/5 | #14 |

## Branch classification and value

- **Base44:** `base44/phase1-booking-operations` (PR #16, squash-merged) contains confirmation and front-desk booking; `base44/phase1-setup-operations` (PR #15) contains the setup progress dashboard and is still unvalidated; `base44/salonos-homepage` preserves the original 18-file design handoff. The preview has an adapted homepage, but the original handoff remains useful as design provenance.
- **ChatGPT:** `chatgpt/salon-registration-management` (PR #8) is part of the integrated feature history; `chatgpt-access-test-2026-12-16` is a temporary access-test branch with no file delta against the preview.
- **Hark:** specialist self-service, salon schedule, registration, customer bookings, password recovery, membership lifecycle, mobile/password role workspaces and staging migrations are ancestors of the current preview. Their PRs remain open historical drafts; the integrated feature stack and preview commits contain their adapted work.
- **Integration/preview:** `integration/feature-stack-staging-0017` (PR #10) is an ancestor of preview. `mvp/launch-readiness` is the base of PR #13. `preview/salonos-orchid-integration` is the current 78-commit preview PR branch.
- **Operations:** `deploy/arvan-vps` contains an earlier Docker/Nitro manual deploy path. Current preview has a separate Staging-guarded Arvan workflow. `main` has 12 unique commits adding manual VPS preflight/domain diagnostics; these are operationally useful but should not be merged blindly because they target the older deployment branch and assumptions.
- **Documentation/archive:** `experiment/ai-comparison-archive` contains useful AI experiment reports/context. `docs/ai-foundation-2026-12` is an older ancestor. `fix/mobile-identity-copy-and-docs` records the verified Staging 0018 state and should be incorporated into current documentation. `qa/staging-contract-ci-2026-12-20` has four unique workflow commits and should be reviewed before reuse.
- **Mobile OTP:** `task/mobile-identity-otp-migration` (PR #14) is a distinct 19-commit candidate. It includes migration 0019 and a local Supabase E2E harness, but its mandatory verified-mobile middleware conflicts with the owner's current rule that unverified numbers must not block operational access before the real SMS provider is connected.

## Preservation

No branch was deleted or rewritten. No tag refs were found. Exact commit and tree SHA pointers are in `snapshots/branch-heads.json`; each tree SHA identifies the immutable file tree for that branch tip.
