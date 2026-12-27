# Local Supabase stand-in (mobile identity tests)

Real Supabase Auth (GoTrue), PostgREST and Postgres 17 on one machine, without Docker, so the OTP
flows can be tested end to end **without sending SMS and without touching staging or production**.
Supabase Auth's *Send SMS hook* points at `gateway.mjs`, which keeps the last code per number for the
test (this is also the production-shaped way to plug in an Iranian SMS provider: the hook calls the
provider instead of keeping the code).

## Setup (once, in a scratch folder `$LOCALSB`)

1. `npm i embedded-postgres@17.12.0-beta.19 pg` and download the GoTrue release
   (`auth-v2.200.0-<arch>.tar.gz` → `./auth/`) and PostgREST (`postgrest-v18.0-linux-static-<arch>` → `./postgrest`).
2. Copy `pg.sh`, `up.sh`, `gateway.mjs`, `migrate.mjs`, `bootstrap.sql` there.
3. Create `keys.env` with a random `JWT_SECRET`, `ANON_KEY` / `SERVICE_KEY` (HS256 JWTs with role
   anon / service_role signed with it), `HOOK_SECRET=v1,whsec_<base64>` and
   `OTP_GUARD_SECRET` (64 hex chars, `openssl rand -hex 32`). Never commit it.
4. `./pg.sh init && ./pg.sh start`, apply `bootstrap.sql` (roles, schemas, storage stand-in),
   `./up.sh` (GoTrue runs its own migrations), then `node migrate.mjs <repo>` (drizzle 0000-latest).

Auth settings used (`up.sh`): phone sign-up on, **Confirm phone on** (`SMS_AUTOCONFIRM=false`),
code 6 digits, 60 s expiry, Send SMS hook → `http://localhost:54400/sms`, Before User Created hook →
`pg-functions://postgres/public/hook_before_user_created` (0019).

## Run

- App: `OTP_GUARD_SECRET` from keys.env, `VITE_SUPABASE_URL` / `SUPABASE_URL=http://127.0.0.1:54321`, the anon key as publishable key,
  `SUPABASE_SERVICE_ROLE_KEY` = service key; `vite dev --port 8090`.
- `APP_URL=http://127.0.0.1:8090 ANON_KEY=… SERVICE_KEY=… node mobile-identity.e2e.mjs`
  (Playwright; `SHOTS=<dir>` saves mobile screenshots). It seeds and deletes its own rows.
