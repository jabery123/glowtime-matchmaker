<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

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

Before starting a task, read `docs/ai-work-log.md` in addition to this file, `docs/PROJECT_GUIDE.md` and `roadmap.md`.

- Do not repeat a full project, architecture or security audit by default. Prior reviews and open findings are recorded in `docs/ai-work-log.md`; work on the assigned item only.
- Use a dedicated branch for each task. Never push directly to `main` or rewrite published history.
- Keep changes narrowly scoped, add focused tests, and report only validation that was actually executed.
- Update `docs/ai-work-log.md` and `docs/PROJECT_GUIDE.md` when a change affects project behavior or architecture.
