// Numbering: named after chain proposal 0007; on the main migration path (PR #9) it is 0009_*.sql.
// Applies drizzle/migrations 0000-0007 (state as of 0007; 0008 is checked by check-0008.mjs) to an in-memory PostgreSQL (PGlite) and checks registration,
// membership, salon approval, the central review functions and the private-file rules.
// This is plain PostgreSQL with small stand-ins for Supabase's auth and storage schemas. It is NOT a test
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
  .filter((f) => f.endsWith(".sql") && f < "0010")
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

console.log("1. Existing data and access survive the migration");
check(
  "existing salon A is approved and public",
  (await as(null, `select id from salons where id=$1`, [A])).n === 1,
);
check(
  "existing manager's row got the user id from auth.users",
  (await superuser(`select user_id from salon_members where email=$1`, [MA.email])).rows[0]
    .user_id === MA.id,
);
check(
  "existing manager is still manager of A",
  (await one(MA, `select public.is_salon_manager($1) ok`, [A])).ok === true,
);
allowed(
  "existing manager still changes A's settings",
  await as(MA, `update salons set show_durations=true where id=$1 returning id`, [A]),
);
check(
  "email-only specialist (no account yet at migration time) keeps access",
  (await one(OLD_SP, `select public.specialist_can($1,$2,'schedule') ok`, [A, SP1])).ok === true,
);
check(
  "on sign-in the email-only membership is linked to the user id",
  (await one(OLD_SP, `select public.claim_my_memberships() n`)).n === 1 &&
    (await superuser(`select user_id from salon_members where email=$1`, [OLD_SP.email])).rows[0]
      .user_id === OLD_SP.id,
);
check(
  "after linking, a different account with the same email gets nothing",
  (await one({ id: u(99, "").id, email: OLD_SP.email }, `select public.is_salon_staff($1) ok`, [A]))
    .ok === false,
);

console.log("2. Owners register salons");
const regA = await as(
  OA,
  `select * from public.register_salon('سالن آ','', 'مالک آ','09120000001')`,
);
allowed("owner A registers salon A2", regA);
const SA = regA.rows?.[0]?.salon_id;
const regB = await as(
  OB,
  `select * from public.register_salon('سالن ب','تهران','مالک ب','09120000002')`,
);
allowed("owner B registers salon B2", regB);
const SB = regB.rows?.[0]?.salon_id;
check("a new salon starts as draft", (await statusOf(SA)) === "draft");
check(
  "owner membership is active and tied to the user id",
  (
    await superuser(`select role,status,user_id from salon_members where salon_id=$1`, [SA])
  ).rows.every((r) => r.role === "owner" && r.status === "active" && r.user_id === OA.id),
);
check(
  "registering created the owner's profile",
  (await one(OA, `select full_name, phone from profiles`)).phone === "09120000001",
);
refused(
  "registration needs a signed-in user",
  await as(null, `select * from public.register_salon('x')`),
);
check(
  "a name alone is enough to create a salon (test environment)",
  (await as(C2, `select * from public.register_salon('فقط نام')`)).ok,
);
await superuser(`delete from salons where name='فقط نام'`);

console.log("3. Registering never creates a platform admin");
check(
  "owner A is not a platform admin",
  (await one(OA, `select public.is_platform_admin() ok`)).ok === false,
);
refused(
  "owner A cannot insert a platform admin row",
  await as(OA, `insert into platform_admins (user_id) values ($1) returning user_id`, [OA.id]),
);
refused(
  "owner A cannot give themselves the owner role in another salon",
  await as(
    OA,
    `insert into salon_members (salon_id,email,role) values ($1,$2,'owner') returning id`,
    [SB, OA.email],
  ),
);
refused(
  "owner A cannot choose user_id or status when adding a member",
  await as(
    OA,
    `insert into salon_members (salon_id,email,role,specialist_id,status,user_id) values ($1,'z@x.com','specialist',null,'active',$2) returning id`,
    [SA, OA.id],
  ),
);

console.log("4. Tenant isolation between owners");
check("owner A reads own salon", (await as(OA, `select id from salons where id=$1`, [SA])).n === 1);
refused(
  "owner A cannot read draft salon B2",
  await as(OA, `select id from salons where id=$1`, [SB]),
);
refused(
  "owner A cannot edit salon B2",
  await as(OA, `select public.save_salon_registration($1,'{"city":"x"}'::jsonb,'{}'::jsonb)`, [SB]),
);
refused(
  "owner A cannot read B2's members",
  await as(OA, `select id from salon_members where salon_id=$1`, [SB]),
);
refused(
  "owner A cannot read B2's history",
  await as(OA, `select id from salon_status_history where salon_id=$1`, [SB]),
);
refused(
  "owner A cannot submit B2",
  await as(OA, `select public.submit_salon_for_review($1)`, [SB]),
);

console.log("5. Draft salons are not public and cannot take bookings");
refused("anon cannot see draft A2", await as(null, `select id from salons where id=$1`, [SA]));
refused("a customer cannot see draft A2", await as(C1, `select id from salons where id=$1`, [SA]));
const bookingInDraft = await superuser(
  `select public.create_booking($1, current_date, 'X', '09120000009', '[]'::jsonb)`,
  [SA],
).then(
  () => ({ ok: true }),
  (e) => ({ ok: false, err: e.message }),
);
check(
  "the database refuses a booking for a draft salon (even from the server)",
  !bookingInDraft.ok,
  bookingInDraft,
);
await as(OA, `insert into lines (salon_id,name,sort) values ($1,'خط',1) returning id`, [SA]);
refused(
  "draft salon's catalog is hidden from the public",
  await as(null, `select id from lines where salon_id=$1`, [SA]),
);
allowed(
  "the owner still sees and builds the draft catalog",
  await as(OA, `select id from lines where salon_id=$1`, [SA]),
);

console.log("6. Completing and submitting the request");
const missing = await one(OA, `select public.submit_salon_for_review($1) m`, [SA]);
check("submit lists what is missing (city)", JSON.stringify(missing.m) === '["city"]', missing);
check("status unchanged while something is missing", (await statusOf(SA)) === "draft");
allowed(
  "owner saves fields and extra values before approval",
  await as(
    OA,
    `select public.save_salon_registration($1,'{"city":"تبریز","address":"خیابان ۱","email":"A@x.com"}'::jsonb,
      jsonb_build_object('business_license', jsonb_build_object('value','123','files', jsonb_build_array($2::text || '/license.pdf')))) r`,
    [SA, SA],
  ),
);
refused(
  "files outside the salon folder are refused",
  await as(
    OA,
    `select public.save_salon_registration($1,'{}'::jsonb, jsonb_build_object('logo', jsonb_build_object('files', jsonb_build_array($2::text || '/x.png'))))`,
    [SA, String(SB)],
  ),
);
refused(
  "unknown fields are refused",
  await as(
    OA,
    `select public.save_salon_registration($1,'{"status":"approved"}'::jsonb,'{}'::jsonb)`,
    [SA],
  ),
);
const submitted = await one(OA, `select public.submit_salon_for_review($1) m`, [SA]);
check(
  "submit moves the salon to pending_review",
  JSON.stringify(submitted.m) === "[]" && (await statusOf(SA)) === "pending_review",
  submitted,
);
refused("pending salon is not public", await as(null, `select id from salons where id=$1`, [SA]));
refused(
  "owner cannot edit while the request is under review",
  await as(OA, `select public.save_salon_registration($1,'{"city":"x"}'::jsonb,'{}'::jsonb)`, [SA]),
);

console.log("7. Owners cannot approve themselves");
refused(
  "owner A cannot set status directly",
  await as(OA, `update salons set status='approved' where id=$1 returning id`, [SA]),
);
refused(
  "owner A cannot call the review function",
  await as(OA, `select public.review_salon($1,'approve','')`, [SA]),
);
refused(
  "owner A cannot use the admin edit function",
  await as(
    OA,
    `select public.admin_update_salon($1,'{"name":"xx"}'::jsonb,'{}'::jsonb,'because')`,
    [SA],
  ),
);
refused("owner A cannot read the audit log", await as(OA, `select id from admin_audit_log`));
refused(
  "owner A cannot read dashboard counts",
  await as(OA, `select * from public.admin_salon_counts()`),
);

console.log("8. Platform admin reviews");
check(
  "admin sees every salon",
  (await as(ADM, `select id from salons where id = any($1)`, [[SA, SB, A]])).n === 3,
);
refused(
  "asking for completion needs a reason",
  await as(ADM, `select public.review_salon($1,'request_completion','')`, [SA]),
);
allowed(
  "admin asks for completion with a reason",
  await as(
    ADM,
    `select public.review_salon($1,'request_completion','لطفاً آدرس کامل را بنویسید') s`,
    [SA],
  ),
);
check("status is needs_completion", (await statusOf(SA)) === "needs_completion");
check(
  "owner sees the admin's note",
  (await one(OA, `select review_note from salons where id=$1`, [SA])).review_note.length > 0,
);
allowed(
  "owner edits again after completion was asked",
  await as(
    OA,
    `select public.save_salon_registration($1,'{"address":"خیابان ۱، پلاک ۲"}'::jsonb,'{}'::jsonb) r`,
    [SA],
  ),
);
await as(OA, `select public.submit_salon_for_review($1)`, [SA]);
allowed(
  "admin marks a document accepted, with an audited reason",
  await as(
    ADM,
    `select public.admin_update_salon($1,'{"tagline":"مو و ناخن"}'::jsonb,'{"business_license":"accepted"}'::jsonb,'checked the licence') r`,
    [SA],
  ),
);
allowed("admin approves", await as(ADM, `select public.review_salon($1,'approve','') s`, [SA]));
check("salon A2 is approved", (await statusOf(SA)) === "approved");
allowed("approved salon is public", await as(null, `select id from salons where id=$1`, [SA]));
allowed(
  "approved salon's catalog is public",
  await as(null, `select id from lines where salon_id=$1`, [SA]),
);
refused(
  "approving twice is not a valid transition",
  await as(ADM, `select public.review_salon($1,'approve','')`, [SA]),
);
allowed(
  "admin suspends with a reason",
  await as(ADM, `select public.review_salon($1,'suspend','شکایت مشتری') s`, [SA]),
);
refused("suspended salon is not public", await as(null, `select id from salons where id=$1`, [SA]));
allowed("admin reinstates", await as(ADM, `select public.review_salon($1,'reinstate','') s`, [SA]));
await as(OB, `select public.submit_salon_for_review($1)`, [SB]);
refused(
  "rejecting needs a reason",
  await as(ADM, `select public.review_salon($1,'reject','')`, [SB]),
);
allowed(
  "admin rejects B2 with a reason",
  await as(ADM, `select public.review_salon($1,'reject','مدارک ناقص است') s`, [SB]),
);
check("salon B2 is rejected", (await statusOf(SB)) === "rejected");
const hist = await superuser(
  `select to_status, actor_kind, actor_user_id from salon_status_history where salon_id=$1 order by created_at`,
  [SA],
);
check(
  "status history records each change with who did it",
  hist.rows.length >= 7 &&
    hist.rows.filter((r) => r.actor_kind === "admin").every((r) => r.actor_user_id === ADM.id),
  hist.rows,
);
check(
  "owner reads own salon's history",
  (await as(OA, `select id from salon_status_history where salon_id=$1`, [SA])).n ===
    hist.rows.length,
);
const audit = await as(ADM, `select action, actor_user_id from admin_audit_log`);
check(
  "audit log keeps every admin action with the admin's id",
  audit.ok && audit.n >= 6 && audit.rows.every((r) => r.actor_user_id === ADM.id),
  audit,
);
const counts = await as(ADM, `select * from public.admin_salon_counts()`);
check(
  "dashboard counts by status",
  counts.ok && counts.rows.some((r) => r.status === "rejected" && Number(r.n) === 1),
  counts,
);

console.log("9. Customers");
allowed(
  "a customer creates a profile without any salon membership",
  await as(
    C1,
    `insert into profiles (user_id, full_name, phone) values ($1,'مشتری یک','09121111111') returning user_id`,
    [C1.id],
  ),
);
await as(
  C2,
  `insert into profiles (user_id, full_name, phone) values ($1,'مشتری دو','09122222222')`,
  [C2.id],
);
check(
  "customer has no salon membership",
  (await superuser(`select count(*) n from salon_members where user_id=$1`, [C1.id])).rows[0].n ==
    0,
);
check(
  "customer reads only own profile",
  (await as(C1, `select user_id from profiles`)).rows.every((r) => r.user_id === C1.id),
);
refused(
  "customer cannot read another customer's profile",
  await as(C1, `select user_id from profiles where user_id=$1`, [C2.id]),
);
refused(
  "customer cannot change another customer's profile",
  await as(C1, `update profiles set full_name='x' where user_id=$1 returning user_id`, [C2.id]),
);
refused(
  "customer cannot create a profile for someone else",
  await as(C1, `insert into profiles (user_id) values ($1) returning user_id`, [OB.id]),
);
refused(
  "customer cannot mark their own phone verified",
  await as(C1, `update profiles set phone_verified_at=now() where user_id=$1 returning user_id`, [
    C1.id,
  ]),
);
await superuser(`update profiles set phone_verified_at=now() where user_id=$1`, [C1.id]);
await as(C1, `update profiles set phone='09123333333' where user_id=$1`, [C1.id]);
check(
  "changing the phone clears its verification",
  (await superuser(`select phone_verified_at from profiles where user_id=$1`, [C1.id])).rows[0]
    .phone_verified_at === null,
);
const code = (
  await superuser(
    `select public.create_booking($1, current_date, 'مشتری یک', '09123333333', '[]'::jsonb) c`,
    [A],
  )
).rows[0].c;
await superuser(`update bookings set customer_user_id=$1 where code=$2`, [C1.id, code]);
allowed(
  "customer reads own booking",
  await as(C1, `select id from bookings where code=$1`, [code]),
);
refused(
  "other customer cannot read it",
  await as(C2, `select id from bookings where code=$1`, [code]),
);
refused("anon cannot read bookings", await as(null, `select id from bookings`));

console.log("10. Specialists: invitation, acceptance, isolation");
const SPA = (
  await as(OA, `insert into specialists (salon_id,name,title) values ($1,'سارا','') returning id`, [
    SA,
  ])
).rows[0].id;
const SPBX = (
  await superuser(
    `insert into specialists (salon_id,name,title) values ($1,'نگین','') returning id`,
    [SB],
  )
).rows[0].id;
const inv = await one(OA, `select public.invite_member($1,$2,'specialist',$3) id`, [
  SA,
  S1.email,
  SPA,
]);
check("owner A invites a specialist", !!inv?.id, inv);
check(
  "an invited specialist has no access yet",
  (await one(S1, `select public.is_salon_staff($1) ok`, [SA])).ok === false,
);
allowed(
  "the invited person sees the invitation and the salon name",
  await as(
    S1,
    `select m.id, s.name from salon_members m join salons s on s.id=m.salon_id where m.id=$1`,
    [inv.id],
  ),
);
refused(
  "someone else cannot accept it",
  await as(C1, `select public.respond_to_invitation($1, true)`, [inv.id]),
);
allowed(
  "the specialist accepts",
  await as(S1, `select public.respond_to_invitation($1, true) s`, [inv.id]),
);
check(
  "acceptance links the row to the specialist's user id",
  (await superuser(`select user_id,status from salon_members where id=$1`, [inv.id])).rows[0]
    .user_id === S1.id,
);
check(
  "now the specialist is staff of A2",
  (await one(S1, `select public.is_salon_staff($1) ok`, [SA])).ok === true,
);
check(
  "the specialist reads only their own member row",
  (await as(S1, `select id from salon_members`)).rows.every((r) => r.id === inv.id),
);
refused(
  "the specialist cannot read rejected salon B2",
  await as(S1, `select id from salons where id=$1`, [SB]),
);
refused(
  "the specialist has no permission they were not given",
  await as(
    S1,
    `insert into work_hours (salon_id,specialist_id,weekday,start_min,end_min) values ($1,$2,1,600,900) returning id`,
    [SA, SPA],
  ),
);
refused(
  "owner A cannot link a specialist of salon B2",
  await as(OA, `select public.invite_member($1,'q@x.com','specialist',$2)`, [SA, SPBX]),
);
const invB = await one(OB, `select public.invite_member($1,$2,'specialist',$3) id`, [
  SB,
  S1.email,
  SPBX,
]);
await as(S1, `select public.respond_to_invitation($1, true)`, [invB.id]);
check(
  "one specialist can belong to two salons, each with its own row",
  (await as(S1, `select salon_id from salon_members where status='active'`)).n === 2,
);
refused(
  "membership in B2 does not open A2's other members",
  await as(S1, `select id from salon_members where salon_id=$1 and role='owner'`, [SA]),
);
refused(
  "nor B2's owner row",
  await as(S1, `select id from salon_members where salon_id=$1 and role='owner'`, [SB]),
);
const SPA2 = (
  await as(OA, `insert into specialists (salon_id,name,title) values ($1,'مینا','') returning id`, [
    SA,
  ])
).rows[0].id;
const direct = await as(
  OA,
  `insert into salon_members (salon_id,email,role,specialist_id) values ($1,'d@x.com','specialist',$2) returning status`,
  [SA, SPA2],
);
check(
  "a manager's direct insert (0006 screens) also starts as an invitation",
  direct.ok && direct.rows[0].status === "invited",
  direct,
);

console.log("11. Managers");
const invM = await one(OA, `select public.invite_member($1,$2,'manager') id`, [SA, M2.email]);
check("the owner invites a manager", !!invM?.id, invM);
await as(M2, `select public.respond_to_invitation($1, true)`, [invM.id]);
check(
  "the accepted manager manages A2",
  (await one(M2, `select public.is_salon_manager($1) ok`, [SA])).ok === true,
);
refused(
  "a manager (not owner) cannot invite another manager",
  await as(M2, `select public.invite_member($1,'m3@x.com','manager')`, [SA]),
);
refused(
  "nobody can invite an owner",
  await as(OA, `select public.invite_member($1,'o@x.com','owner')`, [SA]),
);

console.log("12. Private files");
allowed(
  "owner uploads into the salon's folder",
  await as(
    OA,
    `insert into storage.objects (bucket_id,name) values ('salon-private',$1) returning id`,
    [`${SA}/license.pdf`],
  ),
);
refused(
  "owner cannot upload into another salon's folder",
  await as(
    OA,
    `insert into storage.objects (bucket_id,name) values ('salon-private',$1) returning id`,
    [`${SB}/x.pdf`],
  ),
);
refused(
  "another owner cannot read the file",
  await as(OB, `select id from storage.objects where name=$1`, [`${SA}/license.pdf`]),
);
refused(
  "a specialist of the salon cannot read private documents",
  await as(S1, `select id from storage.objects where name=$1`, [`${SA}/license.pdf`]),
);
refused("anon cannot read it", await as(null, `select id from storage.objects`));
allowed(
  "the platform admin can read it",
  await as(ADM, `select id from storage.objects where name=$1`, [`${SA}/license.pdf`]),
);
check(
  "the bucket is private",
  (await superuser(`select public from storage.buckets where id='salon-private'`)).rows[0]
    .public === false,
);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
