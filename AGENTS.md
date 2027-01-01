# SalonOS — AI and repository instructions

## ChatGPT-specific operating protocol

- **ChatGPT only:** before any SalonOS task, read docs/CHATGPT_OPERATING_PROTOCOL.md immediately after this file. That document defines ChatGPT's exclusive role as Technical Integration Lead / Release Gatekeeper / Hands-on Fixer for this owner. This is not a role assignment to other AI agents.
- Other AI agents must not claim or assume ChatGPT's integration-owner role. They receive only the scoped implementation/research task assigned to them and must return branch, commit, changed files, tests actually run and integration notes.
- Mandatory ChatGPT reading order and cross-chat handoff are defined in docs/CHATGPT_OPERATING_PROTOCOL.md and docs/CHATGPT_HANDOFF.md.

## Source of truth, ownership and approval

- GitHub is the single source of truth for application code, configuration, database migrations and technical documentation. The project does not depend on Lovable for editing, schema changes, migrations, builds or deployment.
- AI agents may inspect the repository and report findings. They must not create or edit branches, commits, files, pull requests, or database state unless the owner explicitly authorizes those write actions. Permission is task-scoped; never assume it continues for later tasks.
- Never push directly to `main`, force-push, or rewrite published history. Use a dedicated task/integration branch.
- Database migrations are versioned in `drizzle/migrations/` and tracked in the Drizzle journal. Review and test migrations before applying them. Staging and Production are separate: a staging approval is never permission to change Production.
- Never place secrets in the repository. Keep deployment and database credentials in the VPS environment or GitHub Actions secrets.
- Generated files should be changed only by their generating tool or command.

## Public product integrity rules (all contributors)

- Never expose the words sample, demo, test, or experimental (including Persian equivalents) as public salon, specialist, service, image, card, SEO or customer-facing content.
- Test/demo data must be separated from real data and excluded by server-side query/policy; UI-only hiding is insufficient.
- Never present a duplicated stock image or an image belonging to another salon as a real salon/portfolio image. Verify ownership/licence and association before publishing.
- Never claim a feature exists in Preview/VPS/Production because a route or component exists in a different branch. State the exact branch/SHA and verify the runtime environment before claiming deployment.
- Do not hard-code customer booking caps, OTP requirements, deposits, CAPTCHA, cancellation/no-show penalties or book-for-others policy unless an owner-approved decision exists in the product decision log.

## Project rules

- All scheduling decisions live in the pure module `src/lib/scheduling/engine.ts` (no I/O); server code only loads data and calls it. Why: one tested source of truth for availability, suggestions and booking re-validation.
- Times are stored as a salon-local `day` (date) plus minutes from midnight, never timestamps. Why: salons run on local wall-clock time and this avoids timezone conversion bugs.
- Bookings are written only through the `create_booking` database function, called by the server after `validatePlan`; the exclusion constraint on `booking_items` is the final guard against double-booking a specialist. Why: atomic insert and no client-side writes to booking tables.
- Customer-facing reads of other people's bookings go through `get_busy_intervals` (intervals only). Why: booking rows hold names and phone numbers.
- UI text is Persian, RTL, Jalali dates via `src/lib/format.ts`; engine tests live in `src/test/`.
- Salon choices that change what a customer may see (e.g. hidden durations) are applied in the server function's response, not only in the UI. Why: a hidden value must not reach the browser.
- `docs/PROJECT_GUIDE.md` is the hand-over document for other developers and AI models; update it in the same change whenever a table, route, engine rule or standard changes. Why: the owner continues the project with different tools and must not re-explain it.

- Specialist access and schedule management reuse `staff.functions.ts` → `staff.server.ts` with the caller’s generated `Database` client, and pure schedule rules; never introduce proposed-schema client casts. Why: RLS and generated types must verify the same actual schema.

## AI collaboration workflow

Before starting a task, read `docs/ai-work-log.md` in addition to this file, `docs/PROJECT_GUIDE.md` and `roadmap.md`. Before any repository or database write, verify that the owner explicitly authorized that exact scope.

- Do not repeat a full project, architecture or security audit by default. Prior reviews and open findings are recorded in `docs/ai-work-log.md`; work on the assigned item only.
- Use a dedicated branch for each task. Never push directly to `main` or rewrite published history.
- Keep changes narrowly scoped, add focused tests, and report only validation that was actually executed.
- Update `docs/ai-work-log.md` and `docs/PROJECT_GUIDE.md` when a change affects project behavior or architecture.

## Canonical project plan and current identity policy (2026-12-29)

- `docs/PROJECT_MASTER_PLAN.md` is the single source of truth for current phase status, priorities, completed/verified capabilities and open work.
- `docs/OPEN_ISSUES_AND_TASKS.md` is the actionable task register; `docs/ai-work-log.md` is evidence/history only.
- `docs/PROJECT_GUIDE.md` describes actual architecture and implementation. `roadmap.md`, `docs/PRODUCT_DECISIONS_AND_ROADMAP.md` and phase specifications preserve product history and phase boundaries; they are not parallel status boards.
- Latest explicit owner rule: mobile identity may be used for sign-up/sign-in, but phone verification/OTP is **not mandatory** until the real SMS provider is connected. Owner, platform admin, manager, receptionist, specialist and customer must not be blocked because a phone is unverified. Operational access must not depend on SMS.
- Do not merge PR #14's strict `requireVerifiedMobile` gate or migration 0019 as-is; it conflicts with the current rule. Preserve it as a candidate for adaptation.
- Approved scheduling rule: one-minute start precision. Each specialist is occupied for the selected offer's duration plus cleanup configured for that exact specialist/service; the next booking may start exactly at busy_end.
- Read the master plan and work log before each new task. Record meaningful work in the log and update the task register.
