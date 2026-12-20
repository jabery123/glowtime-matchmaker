# Staging browser checks (real Supabase staging, real Chromium)

Two scripts drive the app in Chromium (Playwright) against the **staging** project only
(`hafrlbsrjbusxciaidjb`); `config.mjs` refuses any other project. Secrets come from env vars only.

- `booking.e2e.mjs`: guest booking end to end (16 checks): free slots, confirmation code, row in the
  database, taken slot hidden, two visitors on one slot, double submit, specialist leave, salon holiday,
  salon hours, network failure + retry, a visitor in another time zone, invalid mobile. It adds and
  removes its own rows only (bookings named `E2E …`, leave/holiday rows with reason `E2E`).
- `password-reset.e2e.mjs`: forgot page → recovery link → new password → sign in, plus used link and
  "no link" refusals (12 checks). It creates and deletes its own `e2e-reset-…@staging.salonos.test`
  user. The link comes from the Admin API (`generate_link`): staging has no custom SMTP, so Supabase's
  built-in mailer refuses non-team addresses (check R2 stays red until SMTP is set).

Setup (scratch folder): `npm i playwright pg && npx playwright install chromium`, copy this folder.
App: run the repo with staging env (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, their `VITE_` twins,
`SUPABASE_SERVICE_ROLE_KEY`) via `vite dev --port 8080`. Staging Auth must allow
`http://127.0.0.1:8080/**` as a redirect URL.

Env for the scripts: `STAGING_SUPABASE_URL`, `STAGING_ANON_KEY`, `STAGING_SERVICE_ROLE_KEY`,
`STAGING_DATABASE_URL` (booking only), optional `APP_URL`. Then `node booking.e2e.mjs`,
`node password-reset.e2e.mjs`.
