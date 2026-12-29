# Staging browser checks (real Supabase staging, real Chromium)

Three browser scripts drive the app in Chromium (Playwright) against the **staging** project only
(`hafrlbsrjbusxciaidjb`); `config.mjs` refuses any other project. Secrets come from env vars only.

- `booking.e2e.mjs`: guest booking end to end (17 functional checks): free slots, confirmation
  code, stored service/cleanup boundary, exact next slot, taken slot hidden, two visitors on one slot,
  double submit, specialist leave, salon holiday, salon hours, network failure + retry, visitor in
  another time zone and invalid mobile. It selects free future work days dynamically and scopes all
  temporary bookings/leave/holiday/salon-hours cleanup to a unique run tag.
- `password-reset.e2e.mjs`: forgot page → recovery link → new password → sign in, plus used link and
  "no link" refusals (12 checks). It creates and deletes its own `e2e-reset-…@staging.salonos.test`
  user. The link comes from the Admin API (`generate_link`): staging has no custom SMTP, so Supabase's
  built-in mailer refuses non-team addresses (check R2 stays red until SMTP is set).

- `phone-auth-roles.e2e.mjs`: mobile + password accounts and role workspaces (33 checks): mobile
  sign-up with instant sign-in, sign-in again (Persian digits), duplicate number, wrong password,
  password change, platform-admin temporary password, owner registers a salon, draft salon not
  public, profile completion, receptionist (invite, front desk page, no settings / members),
  cross-salon refusal, one account with several roles (hub + switcher + landing), older email
  account adding a sign-in mobile, and invite-by-mobile (migration 0018). The workflow reads Auth
  settings without changing them and runs this suite only when phone provider is already enabled
  and phone confirmation is already disabled. Cleanup is restricted to exact run-owned identities,
  salon, admin and audit rows. `SHOTS=<dir>` saves mobile screenshots.

- `scripts/staging/supabase-staging.test.mjs`: API integration suite for Auth, PostgREST/RLS,
  registration/review, memberships, RPC permissions, Storage isolation, session revocation and
  suspension. It now tracks and removes its exact test users, salons and uploaded object, and restores
  the original phone registration-field values and metadata.

The `Staging browser E2E` GitHub workflow is manual-only. Run it only after the exposed Staging
secret key has been rotated and the GitHub Actions secret `SALONOS_ENV` has been updated. The
workflow requires the `staging_secret_rotated` confirmation input and masks all derived credentials.
It runs the API suite and password-recovery browser suite with the Staging API credentials. The
phone-role and booking browser suites also require a direct Staging database URL; add
`STAGING_DATABASE_URL` as a separate GitHub Actions secret if available. No Auth settings or
migrations are changed.

Setup (scratch folder): `npm i playwright pg && npx playwright install chromium`, copy this folder.
App: run the repo with staging env (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, their `VITE_` twins,
`SUPABASE_SERVICE_ROLE_KEY`) via `vite dev --port 8080`. No Auth redirect or provider setting should be changed for the test.

Env for the scripts: `STAGING_SUPABASE_URL`, `STAGING_ANON_KEY`, `STAGING_SERVICE_ROLE_KEY`,
`STAGING_DATABASE_URL` (booking only), optional `APP_URL`. Then `node booking.e2e.mjs`,
`node password-reset.e2e.mjs`.


## Phone-auth / roles browser check (manual, staging only)

This check is intentionally **not** part of the deploy workflow. It creates temporary customer,
owner and legacy-email accounts, one draft salon, and an admin audit row in the staging project.
Its cleanup removes only the user IDs created by this run and the exact salon ID/name created by
this run; it does not sweep other `E2E سالن …` records. Do not run it against production.

1. Use a scratch checkout of this branch. Install dependencies: `npm i playwright pg` and
   `npx playwright install chromium`.
2. Configure the app process with the staging Supabase URL and publishable key (including the
   `VITE_` equivalents), then start it at `http://127.0.0.1:8080` using
   `vite dev --port 8080`. Do not use production credentials.
3. Do not change Supabase Auth settings for this test. The automated workflow reads
   `/auth/v1/settings` and runs the mobile-role browser suite only if the phone provider is
   already enabled and phone confirmation is already disabled. Otherwise it records the suite
   as blocked/skipped; no Auth settings are changed.
4. In a separate terminal, set `STAGING_SUPABASE_URL`,
   `STAGING_ANON_KEY`, `STAGING_SERVICE_ROLE_KEY`, and `STAGING_DATABASE_URL` to the
   matching staging project's values. The database URL must point to project
   `hafrlbsrjbusxciaidjb`; the script rejects a different project reference. Keep secrets in
   environment variables; never commit them or paste them into chat.
5. Run `node phone-auth-roles.e2e.mjs` from this folder. Optionally set
   `SHOTS=./e2e-shots` and `E2E_OUT=./phone-auth-results.json` for screenshots and a result file.

The mobile-invite scenario is expected to pass with the already-applied migration 0018. This script
does not apply migrations or change Auth settings. Cleanup is scoped to the exact phone/email
identities and salon created by the current run; it does not sweep other E2E records. A failed check
does not authorize changing the app or database; inspect the report first.
