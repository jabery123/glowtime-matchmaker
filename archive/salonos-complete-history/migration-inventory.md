# Migration inventory

## Current preview chain

The current preview contains 19 Drizzle migration files, journal entries 0000–0018, and the Staging database's `drizzle.__drizzle_migrations` contains 19 rows. The 19 database `created_at` values match the 19 current journal `when` values exactly. Git blob SHAs for the current migration files are included below as immutable file identifiers; they are not the Drizzle SHA-256 hashes stored in the database.

| Index | Migration | Staging | Production evidence | Git blob SHA |
|---:|---|---|---|---|
| 0000 | core_booking_schema | Recorded | Historical guide says main 0000–0008 applied; not independently checked | ce2db258c28e490e273dffde8f3df212f0adb78d |
| 0001 | salon_parallel_and_duration_settings | Recorded | Same historical claim only | b8520e71fd5231c51c8e5f55fa3af0c9657d108f |
| 0002 | salon_members_and_settings_access | Recorded | Same historical claim only | 5d488bcbee52de931adddfcf5092e63f9b7dc5ad |
| 0003 | manager_bookings_access | Recorded | Same historical claim only | edd974f2202f58c791d40ea4cfe09db2a8fece61 |
| 0004 | manager_offer_editing | Recorded | Same historical claim only | 9969d071f1b280ca7279ace27a5b9f474a95a986 |
| 0005 | manager_catalog_management | Recorded | Same historical claim only | eeedcc9b27ac7441fa13fca48a03d76adac45a08 |
| 0006 | restrict_public_work_hours | Recorded | Same historical claim only | 480eaad859e2f8b4d2802c672a7e584dc39af4f1 |
| 0007 | specialist_self_service_integration | Recorded | Same historical claim only | f92439f440cbc2d99aa18a069da2c726b4538d2f |
| 0008 | specialist_service_optional_arguments | Recorded | Same historical claim only | 4afdbe919d8b2bea4642a5e486ac534d3044edd8 |
| 0009 | registration_and_salon_approval | Recorded | No direct Production proof | e5dbf41d8f4b0e36b935fe014dcae4dce8ae9860 |
| 0010 | registration_review_rules | Recorded | No direct Production proof | c8c745088c561f336482a2d9c2c716733586dac3 |
| 0011 | customer_bookings | Recorded | No direct Production proof | f44ef087def75a306bf8045ce92828c5a5fbf5af |
| 0012 | salon_operating_schedule | Recorded | No direct Production proof | 8bfdc135bf820ef28a3fb3e3b085349def890c83 |
| 0013 | membership_lifecycle | Recorded | No direct Production proof | aae9dba00477ca477d8dced7f27d574dd5aaf49f |
| 0014 | registration_field_management | Recorded | No direct Production proof | 74405877310797e487daa31afbdb5ac75eac8098 |
| 0015 | supabase_anon_function_privileges | Recorded | No direct Production proof | bdc041db391e0bac8f6e41c9a1f4dc1691d819f9 |
| 0016 | supabase_column_update_grants | Recorded | No direct Production proof | f52acd3b1ed8c4edfeab9d20eaf1390fcd1661c3 |
| 0017 | salon_private_bucket_limits | Recorded | No direct Production proof | fcdb248ec6650d628bc82b084cf94e2e97433d4c |
| 0018 | front_desk_and_account_invites | Recorded; verified by Staging catalog + journal | Not checked | 2e16fee6cae6ade01e7c45bc1441ae139da73083 |

## Important numbering history

- Hark's original proposal 0006 for specialist self-service is archival. The active chain uses main's 0006 (`restrict_public_work_hours`) and 0007/0008 for specialist self-service/optional RPC args.
- Hark's feature chain 0007–0012 was ported onto main as 0009–0014. Do not restore the old numbers or apply the original chain on top of the current database.
- 0015–0017 are real-Supabase privilege and private-storage hardening fixes.
- 0018 adds front-desk booking/status and account-ID invitations. Staging migration list reports `20261226185909 / 0018_front_desk_and_account_invites`; the read-only schema catalog confirms the relevant functions/policies exist.
- PR #14 adds `drizzle/migrations/0019_mobile_identity.sql` (Git blob `368df123c7b409e621d0cedd85e55252d78ec06b`) on its separate task branch. The author explicitly reports it is not applied anywhere.
- PR #15 adds `docs/schema-proposals/0019_setup_rules.sql` (Git blob `be3c712f0e8f890b4840489c3f0da6f67e6bd4ab`). It is a proposal outside `drizzle/migrations`, not a journal entry, and not applied. The shared 0019 label is a numbering collision risk if both proposals are ever promoted.

## Staging ledgers and catalog findings (read-only, 2026-12-29)

- Project `hafrlbsrjbusxciaidjb`: ACTIVE_HEALTHY, PostgreSQL 17.12.
- `drizzle.__drizzle_migrations`: 19 rows, IDs 1–19; created_at values match journal 0000–0018. Hashes were captured but not independently recomputed from SQL bytes in this pass.
- Supabase's `supabase_migrations.schema_migrations` / `list_migrations` shows one record: `20261226185909 / 0018_front_desk_and_account_invites`. This is a separate ledger from Drizzle and must not be mistaken for the 19-row Drizzle history.
- 23 public base tables, all with RLS enabled; 73 public policies, 76 public functions and 16 public triggers.
- The table `drizzle.__drizzle_migrations` has RLS disabled. A read-only privilege query found no USAGE on schema `drizzle` and no SELECT/INSERT/UPDATE grants for `anon` or `authenticated`; current Data API exposure was therefore not demonstrated. Supabase's security advisor still flags the disabled RLS as Critical. Do not auto-apply the suggested RLS change; review schema exposure and migration tooling first.
- Production migration status is unknown from direct evidence. The historical guide says 0000–0008 were on Production, but no Production project was queried.

## Execution policy

No migration was run, edited or applied during this inventory. No Auth settings, data rows, Storage objects or Production resources were changed.
