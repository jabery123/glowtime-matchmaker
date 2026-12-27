# SalonOS — AI and repository instructions

## Source of truth, ownership and approval

- GitHub is the single source of truth for application code, configuration, database migrations and technical documentation. The project does not depend on Lovable for editing, schema changes, migrations, builds or deployment.
- AI agents may inspect the repository and report findings. They must not create or edit branches, commits, files, pull requests, or database state unless the owner explicitly authorizes those write actions. Permission is task-scoped; never assume it continues for later tasks.
- Never push directly to `main`, force-push, or rewrite published history. Use a dedicated task/integration branch.
- Database migrations are versioned in `drizzle/migrations/` and tracked in the Drizzle journal. Review and test migrations before applying them. Staging and Production are separate: a staging approval is never permission to change Production.
- Never place secrets in the repository. Keep deployment and database credentials in the VPS environment or GitHub Actions secrets.
- Generated files should be changed only by their generating tool or command.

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

## Canonical product roadmap and identity policy (2026-12-28)

- The only current execution roadmap is the root `roadmap.md` on `preview/salonos-orchid-integration`. Do not select or revive a roadmap from an older branch, PR, archived report, or historical work log.
- Product decisions and phase boundaries live in `docs/PRODUCT_DECISIONS_AND_ROADMAP.md`; Phase 1 details live in `docs/phases/phase-01-foundation.md`.
- `docs/PROJECT_GUIDE.md` describes actual implementation status, not desired scope. `docs/ai-work-log.md` contains historical evidence; historical plans are not current instructions.
- If documents conflict, apply this order: explicit latest owner decision; `AGENTS.md` safety/work rules; `docs/PRODUCT_DECISIONS_AND_ROADMAP.md` product decisions; Phase 1 specification for Phase 1 details; root `roadmap.md` execution order; Project Guide for code reality; Work Log for historical evidence. Report unresolved conflicts instead of guessing.
- Product identity is mobile-only: verified mobile number is the central identity. Do not add email/Google registration, sign-in, email recovery, or email-based invitations. Existing legacy accounts require a separately planned safe mobile migration; do not silently merge or delete accounts.
- The Phase 1 salon panel must include the data-driven visual Setup progress map described in `docs/phases/phase-01-foundation.md`.

