# Feature inventory and integration disposition

| Capability | Evidence/source | Current preview disposition | Remaining verification / risk |
|---|---|---|---|
| Multi-tenant salon catalogue, services, specialists and service-specific offers | PRs #2, #3, #5, #10; migrations 0000–0014 | Integrated | Validate tenant isolation and real role permissions in browser |
| Specialist self-service, own hours, dated hours, time off, stations | PR #2 and PR #10 | Integrated | Stations are configuration only; resource capacity is not enforced by the scheduling engine |
| Salon weekly hours and closures | PR #5 / migration 0012 | Integrated and present in Staging | Browser test and Jalali exception-calendar test remain |
| Salon registration, dynamic fields, central review and audit | PRs #3 and #8; migrations 0009, 0010, 0014 | Integrated | Real admin review journey needs browser verification |
| Customer accounts, booking history and cancellation rules | PR #4 / migration 0011 | Integrated | Verify account path never falls back to guest on auth errors |
| Membership invitations, roles, permissions, last-owner protection and history | PR #7 / migration 0013 | Integrated | Real cross-salon and concurrent role tests not rerun on current preview |
| Mobile + password sign-in and role workspaces | PR #12 / PR #13 | Integrated; phone confirmation was disabled in Staging test phase | Current owner rule: unverified mobile must not block any operational role before SMS is connected |
| Mobile OTP, legacy account move and mobile invitations | PR #14 / migration 0019 | Candidate only; not integrated | Strict verified-mobile middleware blocks users; adapt to optional verification or do not merge. Migration 0019 not applied |
| Password recovery | PR #6 | Legacy email recovery present | Product target excludes email recovery; mobile recovery waits for SMS provider; real SMTP was not validated |
| Public-duration privacy | PR #1 and integration stack | Integrated | Keep server-side redaction; review current code after later changes |
| Final booking confirmation dialog | PR #16 squash commit | Integrated | Modal must include all available summary data; deposit terms not implemented in Phase 1 |
| Six-service cap and guest/account validation | PR #16 | Integrated | Six services is current technical ceiling, not unlimited booking |
| Walk-in and phone booking | PR #16 | Integrated | Browser/RLS test as owner, manager and receptionist remains |
| Atomic booking write and no-overlap protection | Base schema and PR #16 reuse | Existing RPC/constraint path | Concurrency tests on current DB not run in this pass |
| One-minute booking start precision | Current owner decision 2026-12-29 | Not implemented | Engine uses `data.step`; `validatePlan` rejects off-grid starts; tests still assert 15/30-minute grid. Must change to one-minute anchors and validation |
| Specialist/service-specific cleanup | `specialist_services.cleanup_min`, `busy_end_min` and engine Offer.cleanup | Schema and engine support are present | Add regression test that specialist's next booking starts exactly at prior service duration + that specialist's cleanup |
| Setup progress dashboard | PR #15 | Candidate only; not in preview | 10 files, 887 additions; no CI or runtime tests. Review required-step rules, station dependency and booking horizon/lead-time gap |
| Arvan preview deployment | PR #13 and current `.github/workflows/deploy-arvan.yml` | Integrated | Current workflow has explicit Staging project-ref guard; successful deploy checks root HTTP only, not browser workflows |
| Base44 original homepage handoff | `base44/salonos-homepage` | Adapted homepage in preview; original source is branch-only | Preserve original components/data contract for provenance; don't replace current app wholesale |
| Main-branch manual VPS diagnostics | 12 unique main commits | Not integrated | Useful but tied to older deploy branch/secrets; preserve and review before copying |
| AI experiment reports/context | `experiment/ai-comparison-archive` | Branch-only | Preserve as historical evidence; do not treat reports as implementation proof |

## Tests and operational evidence

- Latest preview head `aff8c130`: GitHub Actions Branch CI passed (Vitest, production build, TypeScript, changed-file ESLint) on 2026-12-29 13:45 UTC.
- Latest preview deploy passed on the same SHA after the workflow validated the Staging Supabase URL/key and completed SSH deploy; root HTTP health check succeeded. This is preview/Staging, not Production.
- PR #16 CI passed: 24 test files / 249 tests, TypeScript, build and changed-file ESLint.
- PR #12 reports 239 Vitest tests and 33/33 staging browser E2E; those were historical runs before Staging migration 0018 was applied.
- PR #9 reports 68 staging checks passed, 0 failed, 2 email checks skipped for SMTP.
- PR #14 reports local Supabase stand-in tests and browser E2E; it was not run against Staging and its migration remains unapplied.
- PR #15 tests are present but explicitly not executed. No PR #15 GitHub Actions run exists.
- No full browser journey was run in this inventory. No local clone/test run was possible because the execution environment could not resolve GitHub during clone.
