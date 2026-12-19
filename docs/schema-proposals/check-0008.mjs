// Numbering: named after chain proposal 0008; on the main migration path (PR #9) it is 0010_*.sql.
// Applies drizzle/migrations 0000-0008 to an in-memory PostgreSQL (PGlite) and checks the 0008
// corrections: test-friendly field rules, owner fields under the same rules, mobile present vs verified,
// one review state per field that the approval honours, and the admin's audited edit.
// Plain PostgreSQL with stand-ins for Supabase auth and storage; NOT a test against real Supabase.
// Run from a scratch folder:  npm i @electric-sql/pglite  &&  node check-0008.mjs <repo>
// against a real Supabase project (Auth, Storage API and PostgREST are not involved).
// Run from a scratch folder:  npm i @electric-sql/pglite  &&  node check-0007.mjs <repo>
// Exit code 1 when a check fails.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "fs";

const repo = process.argv[2] ?? ".";
const db = new PGlite({ extensions: { btree_gist, pgcrypto } });

await db.exec(`
create schema extensions; create schema auth; create schema storage;
create extension pgcrypto with schema extensions;
create role anon; create role authenticated; create role service_role;
create table auth.users (id uuid primary key, email text);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]); -- same columns as Supabase (0017 sets them)
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, extensions, public, storage to anon, authenticated, service_role;
grant execute on all functions in schema auth, storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
`);

const dir = `${repo}/drizzle/migrations`;
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const apply = async (f) => {
  await db.exec(fs.readFileSync(`${dir}/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  console.log("applied", f);
};

// Before 0007: the live state today (0000-0006), with an existing manager who has an account and an
// email-only specialist login who has not signed up yet.
for (const f of files.filter((f) => f < "0009")) await apply(f);
const A = "a0000000-0000-0000-0000-000000000001";
const SP1 = "d0000000-0000-0000-0000-000000000001";
const MA_EMAIL = (await db.query(`select email from salon_members where salon_id=$1`, [A])).rows[0]
  .email;
const u = (n, email) => ({ id: `e0000000-0000-0000-0000-${String(n).padStart(12, "0")}`, email });
const MA = u(1, MA_EMAIL);
const OLD_SP = u(2, "old-specialist@example.com");
await db.query(`insert into auth.users values ($1,$2)`, [MA.id, MA.email]);
await db.query(
  `insert into salon_members (salon_id,email,role,specialist_id,can_edit_schedule) values ($1,$2,'specialist',$3,true)`,
  [A, OLD_SP.email, SP1],
);
for (const f of files.filter((f) => f >= "0009")) await apply(f);
console.log("");

const OA = u(10, "owner-a@example.com");
const OB = u(11, "owner-b@example.com");
const ADM = u(12, "admin@example.com");
const C1 = u(13, "customer1@example.com");
const C2 = u(14, "customer2@example.com");
const S1 = u(15, "spec@example.com");
const M2 = u(16, "manager2@example.com");
for (const x of [OLD_SP, OA, OB, ADM, C1, C2, S1, M2])
  await db.query(`insert into auth.users values ($1,$2)`, [x.id, x.email]);
await db.query(`insert into platform_admins (user_id, note) values ($1,'set by SQL editor')`, [
  ADM.id,
]);

const superuser = (sql, params = []) => db.query(sql, params);
async function as(who, sql, params = []) {
  const claims = who ? JSON.stringify({ sub: who.id, email: who.email }) : "";
  await db.exec(
    `reset role; select set_config('request.jwt.claims', '${claims}', false); set role ${who ? "authenticated" : "anon"};`,
  );
  try {
    const r = await db.query(sql, params);
    return { ok: true, n: r.rows.length || r.affectedRows || 0, rows: r.rows };
  } catch (e) {
    return { ok: false, err: e.message };
  } finally {
    await db.exec("reset role");
  }
}
let failures = 0;
function check(name, pass, detail) {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${pass ? "" : `  ${JSON.stringify(detail)}`}`);
}
const allowed = (name, r) => check(name, r.ok && r.n > 0, r);
const refused = (name, r) => check(name, !r.ok || r.n === 0, r);
const one = async (who, sql, params) => (await as(who, sql, params)).rows?.[0];
const statusOf = async (id) =>
  (await superuser(`select status from salons where id=$1`, [id])).rows[0].status;

const flags = (key, set) =>
  superuser(`update salon_registration_fields set ${set} where key=$1`, [key]);
const setting = (key, value) =>
  superuser(`update platform_settings set value=$2::jsonb where key=$1`, [
    key,
    JSON.stringify(value),
  ]);
const missingFor = async (who, salon, purpose) =>
  (await one(who, `select public.salon_missing_fields($1,$2) m`, [salon, purpose]))?.m;
const register = async (who, name) =>
  (await as(who, `select * from public.register_salon($1)`, [name])).rows[0].salon_id;

console.log("1. Test environment: only the salon name is needed");
const X1 = await register(OA, "فقط نام");
check("a salon is created from its name alone", (await statusOf(X1)) === "draft");
check(
  "nothing is missing to submit (no city, no owner name or mobile, no files)",
  JSON.stringify(await missingFor(OA, X1, "submit")) === "[]",
);
allowed(
  "completing the request with an empty value is allowed",
  await as(OA, `select public.save_salon_registration($1,'{"city":""}'::jsonb,'{}'::jsonb) r`, [
    X1,
  ]),
);
const sub = await one(OA, `select public.submit_salon_for_review($1) m`, [X1]);
check(
  "the request is submitted with nothing else filled",
  JSON.stringify(sub.m) === "[]" && (await statusOf(X1)) === "pending_review",
  sub,
);
check(
  "the name stays required",
  (await superuser(`select required_to_submit from salon_registration_fields where key='name'`))
    .rows[0].required_to_submit === true,
);
refused(
  "and a salon without a valid name is still refused",
  await as(OB, `select * from public.register_salon('x')`),
);

console.log("2. Production flags still work, owner fields included");
const X2 = await register(OB, "سالن دو");
await flags("city", "required_to_submit=true");
await flags("owner_name", "required_to_submit=true");
await flags("owner_mobile", "required_to_submit=true");
check(
  "required salon and owner fields block submission when empty",
  JSON.stringify(await missingFor(OB, X2, "submit")) === '["city","owner_name","owner_mobile"]',
  await missingFor(OB, X2, "submit"),
);
const blocked = await one(OB, `select public.submit_salon_for_review($1) m`, [X2]);
check("status stays draft while they are missing", (await statusOf(X2)) === "draft", blocked);
await as(OB, `select public.save_salon_registration($1,'{"city":"تهران"}'::jsonb,'{}'::jsonb)`, [
  X2,
]);
await as(
  OB,
  `update profiles set full_name='مالک دو', phone='09120000002' where user_id=$1 returning user_id`,
  [OB.id],
);
check(
  "filled owner fields count as present",
  JSON.stringify(await missingFor(OB, X2, "submit")) === "[]",
  await missingFor(OB, X2, "submit"),
);
await setting("salon_owner_requires_verified_phone", true);
check(
  "with verification switched on, a present but unverified mobile is reported separately",
  JSON.stringify(await missingFor(OB, X2, "submit")) === '["owner_mobile:unverified"]',
  await missingFor(OB, X2, "submit"),
);
check(
  "and blocks submission",
  JSON.stringify((await one(OB, `select public.submit_salon_for_review($1) m`, [X2])).m) ===
    '["owner_mobile:unverified"]' && (await statusOf(X2)) === "draft",
);
await superuser(`update profiles set phone_verified_at=now() where user_id=$1`, [OB.id]);
check(
  "once the server verifies the mobile it passes",
  JSON.stringify(await missingFor(OB, X2, "submit")) === "[]",
);
await setting("salon_owner_requires_verified_phone", false);
await flags("city", "required_to_submit=false");
await flags("owner_name", "required_to_submit=false, required_to_activate=true");
await flags("owner_mobile", "required_to_submit=false");
const X3 = await register(C1, "سالن سه");
check(
  "required_to_activate applies to owner fields at approval, not at submission",
  JSON.stringify(await missingFor(C1, X3, "submit")) === "[]" &&
    (await missingFor(ADM, X3, "activate")).includes("owner_name"),
  await missingFor(ADM, X3, "activate"),
);
await flags("owner_name", "required_to_activate=false");
refused(
  "a purpose other than submit / activate is refused",
  await as(ADM, `select public.salon_missing_fields($1,'other')`, [X3]),
);

console.log("3. One review per field; approval honours every review");
await as(OB, `select public.submit_salon_for_review($1)`, [X2]);
await as(ADM, `select public.review_salon($1,'request_completion','مجوز را بفرستید')`, [X2]);
await as(
  OB,
  `select public.save_salon_registration($1,'{}'::jsonb, jsonb_build_object('business_license', jsonb_build_object('value','','files', jsonb_build_array($2::text || '/license.pdf'))))`,
  [X2, String(X2)],
);
await as(OB, `select public.submit_salon_for_review($1)`, [X2]);
const act = await missingFor(ADM, X2, "activate");
check(
  "uploaded documents and the owner mobile wait for review, they are not accepted by existing",
  act.includes("business_license:not_reviewed") && act.includes("owner_mobile:not_reviewed"),
  act,
);
refused(
  "approval is refused while they wait",
  await as(ADM, `select public.review_salon($1,'approve','')`, [X2]),
);
await as(
  ADM,
  `select public.admin_update_salon($1,'{}'::jsonb,'{"business_license":"rejected","owner_mobile":"accepted"}'::jsonb,'licence unreadable')`,
  [X2],
);
check(
  "a rejected document is reported as rejected",
  JSON.stringify(await missingFor(ADM, X2, "activate")) === '["business_license:rejected"]',
  await missingFor(ADM, X2, "activate"),
);
refused("and blocks approval", await as(ADM, `select public.review_salon($1,'approve','')`, [X2]));
check(
  "the owner sees the review of their own salon",
  (await as(OB, `select field_key, state from salon_field_reviews where salon_id=$1`, [X2])).n ===
    2,
);
refused(
  "another owner does not",
  await as(OA, `select field_key from salon_field_reviews where salon_id=$1`, [X2]),
);
refused(
  "owners cannot write reviews",
  await as(
    OB,
    `insert into salon_field_reviews (salon_id, field_key, state) values ($1,'business_license','accepted') returning salon_id`,
    [X2],
  ),
);
await as(ADM, `select public.review_salon($1,'request_completion','مجوز خوانا بفرستید')`, [X2]);
await as(
  OB,
  `select public.save_salon_registration($1,'{}'::jsonb, jsonb_build_object('business_license', jsonb_build_object('value','','files', jsonb_build_array($2::text || '/license-2.pdf'))))`,
  [X2, String(X2)],
);
check(
  "a re-uploaded document goes back to not reviewed",
  (
    await superuser(
      `select count(*) n from salon_field_reviews where salon_id=$1 and field_key='business_license'`,
      [X2],
    )
  ).rows[0].n == 0,
);
await as(OB, `update profiles set phone='09129999999' where user_id=$1`, [OB.id]);
check(
  "a changed owner mobile goes back to not reviewed",
  (
    await superuser(
      `select count(*) n from salon_field_reviews where salon_id=$1 and field_key='owner_mobile'`,
      [X2],
    )
  ).rows[0].n == 0,
);
await as(OB, `select public.submit_salon_for_review($1)`, [X2]);
await as(
  ADM,
  `select public.admin_update_salon($1,'{}'::jsonb,'{"business_license":"accepted","owner_mobile":"accepted"}'::jsonb,'checked again')`,
  [X2],
);
allowed(
  "with every review accepted the salon is approved",
  await as(ADM, `select public.review_salon($1,'approve','') s`, [X2]),
);
check("salon is approved", (await statusOf(X2)) === "approved");
const X1act = await missingFor(ADM, X1, "activate");
check(
  "a salon with nothing that needs review can be approved in the test environment",
  JSON.stringify(X1act) === "[]",
  X1act,
);

console.log("4. The admin edits salon data, with an audited reason");
allowed(
  "admin corrects name and address",
  await as(
    ADM,
    `select public.admin_update_salon($1,'{"name":"سالن یک اصلاح‌شده","address":"خیابان ۲"}'::jsonb,'{}'::jsonb,'typo in name') r`,
    [X1],
  ),
);
const edited = (await superuser(`select name, address from salons where id=$1`, [X1])).rows[0];
check(
  "the change is saved",
  edited.name === "سالن یک اصلاح‌شده" && edited.address === "خیابان ۲",
  edited,
);
const log = (
  await superuser(
    `select actor_user_id, detail from admin_audit_log where salon_id=$1 and action='salon.edit' order by created_at desc limit 1`,
    [X1],
  )
).rows[0];
check(
  "the audit log keeps the reason, old and new values and the admin",
  log.actor_user_id === ADM.id &&
    log.detail.reason === "typo in name" &&
    log.detail.before.name === "فقط نام" &&
    log.detail.after.name === "سالن یک اصلاح‌شده" &&
    !("city" in log.detail.before),
  log,
);
refused(
  "an edit without a reason is refused",
  await as(ADM, `select public.admin_update_salon($1,'{"city":"x"}'::jsonb,'{}'::jsonb,'')`, [X1]),
);
refused(
  "an empty edit is refused",
  await as(ADM, `select public.admin_update_salon($1,'{}'::jsonb,'{}'::jsonb,'nothing')`, [X1]),
);
refused(
  "a review of an unknown field is refused",
  await as(
    ADM,
    `select public.admin_update_salon($1,'{}'::jsonb,'{"nope":"accepted"}'::jsonb,'bad key')`,
    [X1],
  ),
);
refused(
  "the status cannot be changed through the edit",
  await as(
    ADM,
    `select public.admin_update_salon($1,'{"status":"approved"}'::jsonb,'{}'::jsonb,'sneaky')`,
    [X1],
  ),
);
refused(
  "an owner cannot use the admin edit",
  await as(
    OA,
    `select public.admin_update_salon($1,'{"name":"خودم"}'::jsonb,'{}'::jsonb,'my salon')`,
    [X1],
  ),
);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
