# AI work log

## 2026-12-19 Hark: Supabase staging and migration reconciliation (branch hark/staging-migrations)
- Created staging project hafrlbsrjbusxciaidjb; restored public + drizzle from the 2026-12-18 backup
  (counts equal to the dump: 12 tables, 17 functions, 50 policies, 8 triggers, 9 migration rows, same data rows).
- Ported chain 0007-0012 as 0009-0014 on top of main's 0000-0008; added 0015 (anon EXECUTE), 0016 (column
  UPDATE grants; a manager could self-approve a salon), 0017 (private bucket limits). All applied on staging only,
  each recorded in drizzle.__drizzle_migrations with its file hash.
- Real checks: scripts/staging/supabase-staging.test.mjs 68 passed, 0 failed, 2 skipped (e-mail needs SMTP).
- Not done: app branch not yet rebased on this migration path; no staging build of the app; production untouched.
