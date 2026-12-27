// Applies drizzle/migrations 0000-0018 to PGlite, adds data an older database would hold (an email
// account with an email-only membership), applies 0019 and checks it: verified mobile only from
// Supabase Auth, invitations by mobile before an account exists, email no longer an identity, OTP
// guard for the service role only. Plain PostgreSQL with auth stand-ins (columns as Supabase Auth's);
// the real Supabase Auth flow is covered by scripts/local-supabase/mobile-identity.e2e.mjs.
// Run from a scratch folder:  npm i @electric-sql/pglite && node check-0019.mjs <repo>
import fs from "fs";

const repo = process.argv[2] ?? ".";
const { PGlite } = await import("@electric-sql/pglite");
const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
const db = new PGlite({ extensions: { btree_gist, pgcrypto } });

await db.exec(`
create schema extensions; create schema auth; create schema storage;
create extension pgcrypto with schema extensions;
create role anon; create role authenticated; create role service_role bypassrls;
create role supabase_auth_admin;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz,
  phone text unique, phone_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}',
  raw_app_meta_data jsonb default '{}',
  email_change text default '', email_change_token_new text default '',
  email_change_token_current text default '', email_change_confirm_status smallint default 0);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, provider text, provider_id text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade);
create table auth.refresh_tokens (id bigserial primary key, session_id uuid references auth.sessions(id) on delete cascade, token text);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]);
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
const apply = async (f) =>
  db.exec(fs.readFileSync(`${dir}/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
for (const f of files.filter((f) => f < "0019")) await apply(f);

const su = (sql, params = []) => db.query(sql, params);
const A = "a0000000-0000-0000-0000-000000000001"; // seed salon, approved
const id = (n) => `e0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
// Before 0019: an older account E with a CONFIRMED email and an email-only (unlinked) membership,
// an older account U with an UNCONFIRMED email and one too, a Google account G, and an email
// invitation to someone without an account.
const E = { id: id(1), email: "legacy@example.com" };
const U = { id: id(6), email: "unconfirmed@example.com" };
const G = { id: id(7), email: "google@example.com" };
await su(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [
  E.id,
  E.email,
]);
await su(`insert into auth.users (id, email) values ($1, $2)`, [U.id, U.email]);
await su(
  `insert into auth.users (id, email, email_confirmed_at, phone, phone_confirmed_at, raw_app_meta_data)
   values ($1, $2, now(), '989126666666', now(), '{"provider":"google"}')`,
  [G.id, G.email],
);
const P = { id: id(10) };
await su(
  `insert into auth.users (id, phone, phone_confirmed_at, raw_app_meta_data)
   values ($1, '989128888888', now(), '{"provider":"phone"}')`,
  [P.id],
);
await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'phone', 'native-existing')`, [P.id]);
await su(
  `insert into auth.identities (user_id, provider, provider_id) values ($1,'email','e'), ($2,'email','u'), ($3,'google','g-123')`,
  [E.id, U.id, G.id],
);
for (const email of [E.email, U.email])
  await su(
    `insert into salon_members (salon_id, email, role, status) values ($1, $2, 'receptionist', 'active')`,
    [A, email],
  );
await su(
  `insert into salon_members (salon_id, email, role, status) values ($1, 'nobody@example.com', 'manager', 'invited')`,
  [A],
);
await apply(files.find((f) => f.startsWith("0019")));
console.log("applied 0000-0019");
check(
  "a pre-existing native phone-only account is backfilled as trusted",
  (await su(`select public.mobile_identity_is_active($1) as v`, [P.id])).rows[0].v === true,
);
check(
  "a pre-existing OAuth account with a confirmed phone remains legacy until migration",
  (await su(`select 1 from legacy_accounts where user_id=$1`, [G.id])).rows.length === 1 &&
    (await su(`select public.mobile_identity_is_active($1) as v`, [G.id])).rows[0].v === false,
);

async function as(who, sql, params = []) {
  const claims = who ? JSON.stringify({ sub: who.id, email: who.email ?? undefined }) : "";
  await db.exec(
    `reset role; select set_config('request.jwt.claims', '${claims}', false); set role ${who === "service" ? "service_role" : who ? "authenticated" : "anon"};`,
  );
  try {
    const r = await db.query(sql, params);
    return { ok: true, n: r.rows.length || r.affectedRows || 0, rows: r.rows };
  } catch (e) {
    return { ok: false, err: e.message, code: e.code };
  } finally {
    await db.exec("reset role");
  }
}
let failures = 0;
const check = (name, pass, detail) => {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${pass ? "" : `  ${JSON.stringify(detail)}`}`);
};
const one = async (sql, params) => (await su(sql, params)).rows[0];

// 1. Email-only membership of an existing account is linked by id; nothing lost.
const linked = await one(`select user_id, status from salon_members where email=$1`, [E.email]);
check(
  "0019 links the older email-only membership to its account by id",
  linked.user_id === E.id && linked.status === "active",
  linked,
);
check(
  "orphan email invitation kept as history (no account to link)",
  (await one(`select count(*)::int n from salon_members where email='nobody@example.com'`)).n === 1,
);

// 2. member_is_me no longer matches by email.
await su(`insert into auth.users (id, email) values ($1, 'other@example.com')`, [id(2)]);
await su(
  `insert into salon_members (salon_id, email, role, status) values ($1, 'other@example.com', 'manager', 'invited')`,
  [A],
);
const viaEmail = await as(
  { id: id(2), email: "other@example.com" },
  `select id from salon_members where email='other@example.com'`,
);
check(
  "an email in the token no longer reaches an unlinked row",
  viaEmail.ok && viaEmail.n === 0,
  viaEmail,
);

// 3. Supabase Auth confirming a number -> verified profile; unconfirmed -> not.
const M = { id: id(3) };
await su(
  `insert into auth.users (id, phone, raw_user_meta_data, raw_app_meta_data) values ($1, '989121111111', '{"full_name":"مریم"}', '{"provider":"phone"}')`,
  [M.id],
);
await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'phone', 'm')`, [M.id]);
check(
  "server marks only an unconfirmed native phone sign-up as pending",
  (await as("service", `select public.begin_mobile_signup($1) as v`, [M.id])).rows[0].v === true,
);
check(
  "an unconfirmed number makes no verified profile",
  !(await one(`select phone_verified_at from profiles where user_id=$1`, [M.id]))
    ?.phone_verified_at,
);
await su(`update auth.users set phone_confirmed_at = now() where id=$1`, [M.id]);
check(
  "a confirmed phone without completed server provenance is not active",
  !(await as("service", `select public.mobile_identity_is_active($1) as v`, [M.id])).rows[0].v,
);
check(
  "server registers the pending mobile account only after phone confirmation",
  (await as("service", `select public.register_mobile_identity($1) as v`, [M.id])).rows[0].v === true,
);
const mp = await one(`select phone, phone_verified_at, full_name from profiles where user_id=$1`, [
  M.id,
]);
check(
  "Auth confirmation writes the mobile and phone_verified_at",
  mp.phone === "09121111111" && !!mp.phone_verified_at && mp.full_name === "مریم",
  mp,
);

// 4. The user cannot fake or move a verified number, not even with a session setting.
await as(
  M,
  `update profiles set phone='09129999999', phone_verified_at=now() where user_id='${M.id}'`,
);
let after = await one(`select phone, phone_verified_at from profiles where user_id=$1`, [M.id]);
check(
  "a user update keeps the verified number and its date",
  after.phone === "09121111111" && String(after.phone_verified_at) === String(mp.phone_verified_at),
  after,
);
const forged = await as(
  M,
  `select set_config('salonos.identity_sync', 'on', false), set_config('role', 'postgres', false)`,
);
await as(
  M,
  `select set_config('salonos.identity_sync', 'on', false); update profiles set phone='09129999999' where user_id='${M.id}'`,
);
after = await one(`select phone, phone_verified_at from profiles where user_id=$1`, [M.id]);
check("a forged session setting does not open the guard", after.phone === "09121111111", {
  after,
  forged,
});
// (SET ROLE is checked on the real Postgres in scripts/local-supabase: PGlite runs as superuser.)
await as(
  "service",
  `update profiles set phone='09127777777', phone_verified_at=now() where user_id='${M.id}'`,
);
after = await one(`select phone, phone_verified_at from profiles where user_id=$1`, [M.id]);
check(
  "even the server role cannot move a verified number (only Auth can)",
  after.phone === "09121111111" && String(after.phone_verified_at) === String(mp.phone_verified_at),
  after,
);
await su(
  `insert into profiles (user_id, phone) values ($1, '09128888888') on conflict do nothing`,
  [E.id],
);
await as(E, `update profiles set phone_verified_at = now() where user_id='${E.id}'`);
check(
  "a user cannot mark their own number verified",
  (await one(`select phone_verified_at from profiles where user_id=$1`, [E.id]))
    ?.phone_verified_at == null,
);
await su(`update auth.users set phone = '989121111112', phone_confirmed_at = now() where id = $1`, [
  M.id,
]);
check(
  "a number change confirmed by Auth moves the profile",
  (await one(`select phone from profiles where user_id=$1`, [M.id])).phone === "09121111112",
);
await su(`update auth.users set phone = '989121111111' where id = $1`, [M.id]);

// 5. Invitation by mobile before the account exists, linked on confirmation, answered by its owner only.
const owner = await one(
  `select m.user_id from salon_members m
    join mobile_identity_accounts a on a.user_id = m.user_id
   where m.salon_id=$1 and m.role='owner' and m.status='active' and m.user_id is not null
   limit 1`,
  [A],
);
const OWNER = owner ? { id: owner.user_id } : null;
if (!OWNER) {
  // The seed salon's owner row may be email-only: create a fully trusted mobile account for the fixture.
  await su(`insert into auth.users (id, phone, raw_app_meta_data) values ($1, '989120000001', '{"provider":"phone"}')`, [id(9)]);
  await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'phone', 'owner')`, [id(9)]);
  await as("service", `select public.begin_mobile_signup($1)`, [id(9)]);
  await su(`update auth.users set phone_confirmed_at = now() where id=$1`, [id(9)]);
  await as("service", `select public.register_mobile_identity($1)`, [id(9)]);
  await su(
    `insert into salon_members (salon_id, user_id, role, status) values ($1, $2, 'owner', 'active')`,
    [A, id(9)],
  );
}
const OW = OWNER ?? { id: id(9) };
const sp = (await su(`select id from specialists where salon_id=$1 limit 1`, [A])).rows[0].id;
const inv = await as(
  OW,
  `select public.invite_member_phone($1, '۰۹۱۲ ۲۲۲ ۲۲۲۲', 'specialist', $2, '{"schedule":true}') as v`,
  [A, sp],
);
const row =
  inv.ok &&
  (await one(
    `select id, user_id, phone, status, can_edit_schedule from salon_members where id=$1`,
    [inv.rows[0].v],
  ));
check(
  "owner invites a specialist by mobile before an account exists",
  row &&
    row.user_id === null &&
    row.phone === "09122222222" &&
    row.status === "invited" &&
    row.can_edit_schedule,
  inv.ok ? row : inv,
);
check(
  "the same number cannot be invited twice",
  !(await as(OW, `select public.invite_member_phone($1, '09122222222', 'receptionist')`, [A])).ok,
);
const S = { id: id(4) };
await su(`insert into auth.users (id, phone, raw_app_meta_data) values ($1, '989122222222', '{"provider":"phone"}')`, [S.id]);
await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'phone', 's')`, [S.id]);
await as("service", `select public.begin_mobile_signup($1)`, [S.id]);
check(
  "an account with that number but not confirmed is not linked",
  (await one(`select user_id from salon_members where id=$1`, [row.id])).user_id === null,
);
const X = { id: id(5) };
await su(`insert into auth.users (id, phone, raw_app_meta_data) values ($1, '989123333333', '{"provider":"phone"}')`, [X.id]);
await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'phone', 'x')`, [X.id]);
await as("service", `select public.begin_mobile_signup($1)`, [X.id]);
await su(`update auth.users set phone_confirmed_at = now() where id=$1`, [X.id]);
await as("service", `select public.register_mobile_identity($1)`, [X.id]);
check(
  "another account cannot accept it",
  !(await as(X, `select public.respond_to_invitation($1, true)`, [row.id])).ok,
);
await su(`update auth.users set phone_confirmed_at = now() where id=$1`, [S.id]);
await as("service", `select public.register_mobile_identity($1)`, [S.id]);
check(
  "confirming the number links the invitation only after trusted registration",
  (await one(`select user_id from salon_members where id=$1`, [row.id])).user_id === S.id,
);
check(
  "its owner accepts it",
  (await as(S, `select public.respond_to_invitation($1, true)`, [row.id])).ok &&
    (await one(`select status from salon_members where id=$1`, [row.id])).status === "active",
);
const toX = await as(
  OW,
  `select public.invite_member_phone($1, '09123333333', 'receptionist') as v`,
  [A],
);
check(
  "inviting a verified number links the account at once",
  toX.ok &&
    (await one(`select user_id from salon_members where id=$1`, [toX.rows[0].v])).user_id === X.id,
  toX,
);
check(
  "that account can decline",
  (await as(X, `select public.respond_to_invitation($1, false)`, [toX.rows[0].v])).ok &&
    (await one(`select status from salon_members where id=$1`, [toX.rows[0].v])).status ===
      "declined",
);
check(
  "a non-manager cannot invite",
  !(await as(X, `select public.invite_member_phone($1, '09124444444', 'receptionist')`, [A])).ok,
);
check(
  "a bad number is refused",
  !(await as(OW, `select public.invite_member_phone($1, '02188888888', 'receptionist')`, [A])).ok,
);

// 6. Email invitations and raw account-id invitations are closed to users.
check(
  "invite_member (email) is not callable",
  !(await as(OW, `select public.invite_member($1, 'a@b.io', 'receptionist', null, null)`, [A])).ok,
);
check(
  "invite_member_user (0018) is not callable",
  !(await as(OW, `select public.invite_member_user($1, $2, 'receptionist', null, null)`, [A, E.id]))
    .ok,
);

// 7. Member list shows mobiles, never emails.
const list = await as(OW, `select email from public.salon_member_list($1)`, [A]);
check(
  "member list carries no email address",
  list.ok && list.rows.every((r) => !r.email || /^09\d{9}$/.test(r.email)),
  list.rows ?? list,
);

// 8. Server-only lookups and the OTP guard.
for (const call of [
  "account_for_mobile('09121111111')",
  `account_mobile('${M.id}')`,
  "otp_guard_send('0123456789abcdef')",
]) {
  check(
    `users cannot call ${call.split("(")[0]}`,
    !(await as(X, `select public.${call}`)).ok && !(await as(null, `select public.${call}`)).ok,
  );
}
check(
  "account_for_mobile finds only a confirmed number",
  (await as("service", `select public.account_for_mobile('09121111111') as v`)).rows[0].v ===
    M.id &&
    (await as("service", `select public.account_for_mobile('09129999999') as v`)).rows[0].v ===
      null,
);
const K = "0123456789abcdef0123";
const s1 = (await as("service", `select public.otp_guard_send($1) as v`, [K])).rows[0].v;
const s2 = (await as("service", `select public.otp_guard_send($1) as v`, [K])).rows[0].v;
check(
  "a second code within 60 s must wait (one quota per number)",
  s1 === 0 && s2 > 0 && s2 <= 60,
  { s1, s2 },
);
const tries = [];
for (let i = 0; i < 7; i++)
  tries.push((await as("service", `select * from public.otp_guard_begin($1)`, [K])).rows[0]);
check(
  "five attempts are taken, the sixth and later are locked ~15 min",
  tries.slice(0, 5).every((t, i) => t.locked_seconds === 0 && t.attempt === i + 1) &&
    tries.slice(5).every((t) => t.locked_seconds > 800 && t.locked_seconds <= 900),
  tries,
);
await as("service", `select public.otp_guard_success($1)`, [K]);
check(
  "a right answer clears the attempts",
  (await as("service", `select * from public.otp_guard_begin($1)`, [K])).rows[0].attempt === 1,
);
for (const f of [
  "otp_guard_begin('k')",
  "otp_guard_success('k')",
  `retire_legacy_login('${E.id}', null)`,
])
  check(`users cannot call ${f.split("(")[0]}`, !(await as(X, `select public.${f}`)).ok);

// 9. Older account moves: email / OAuth sign-in retired, history kept, same id.
const sE = (await su(`insert into auth.sessions (user_id) values ($1), ($1) returning id`, [E.id]))
  .rows;
check(
  "retiring needs the verified mobile first",
  !(await as("service", `select public.retire_legacy_login($1, $2)`, [E.id, sE[0].id])).ok,
);
await su(`update auth.users set phone='989125555555', phone_confirmed_at=now() where id=$1`, [
  E.id,
]);
check(
  "retire_legacy_login runs for the moved account",
  (await as("service", `select public.retire_legacy_login($1, $2) as v`, [E.id, sE[0].id])).rows[0]
    .v === true,
);
const eu = await one(`select id, email, phone from auth.users where id=$1`, [E.id]);
const eid = (await su(`select provider from auth.identities where user_id=$1`, [E.id])).rows;
const el = await one(
  `select email, email_confirmed, retired_at from legacy_accounts where user_id=$1`,
  [E.id],
);
check(
  "email sign-in is gone from the account: no email, no email identity",
  eu.email === null && eid.every((r) => r.provider === "phone"),
  { eu, eid },
);
check(
  "the email is kept as history with its confirmation",
  el.email === E.email && el.email_confirmed && !!el.retired_at,
  el,
);
const sess = (await su(`select id from auth.sessions where user_id=$1`, [E.id])).rows;
check(
  "every other session is ended, the new one kept",
  sess.length === 1 && sess[0].id === sE[0].id,
  sess,
);
check(
  "memberships keep the same id",
  (await one(`select user_id from salon_members where email=$1`, [E.email])).user_id === E.id,
);
check(
  "a repeated retire from the preserved session is idempotently successful",
  (await as("service", `select public.retire_legacy_login($1, $2) as v`, [E.id, sE[0].id])).rows[0].v ===
    true,
);
const sG = (await su(`insert into auth.sessions (user_id) values ($1) returning id`, [G.id])).rows[0].id;
await su(`update auth.users set phone='989126666666', phone_confirmed_at=now() where id=$1`, [
  G.id,
]);
await as("service", `select public.retire_legacy_login($1, $2)`, [G.id, sG]);
check(
  "a Google account moves on the same id and loses the Google identity",
  (await su(`select provider from auth.identities where user_id=$1`, [G.id])).rows.length === 0 &&
    (await one(`select id from auth.users where id=$1`, [G.id])).id === G.id,
);
const sU = (await su(`insert into auth.sessions (user_id) values ($1) returning id`, [U.id])).rows[0].id;
await su(`update auth.users set phone='989127777777', phone_confirmed_at=now() where id=$1`, [
  U.id,
]);
await as("service", `select public.retire_legacy_login($1, $2)`, [U.id, sU]);
check(
  "an unconfirmed email still does not link its membership after the move",
  (await one(`select user_id from salon_members where email=$1`, [U.email])).user_id === null,
);
const NEW = { id: id(8) };
await su(
  `insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values ($1, 'new@example.com', now(), '{"provider":"google"}')`,
  [NEW.id],
);
check(
  "an account created after 0019 is not an older one",
  !(await one(`select 1 as v from legacy_accounts where user_id=$1`, [NEW.id])),
);
await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'google', 'new-google')`, [NEW.id]);
await su(`update auth.users set phone='989129999999', phone_confirmed_at=now() where id=$1`, [NEW.id]);
await su(`insert into auth.identities (user_id, provider, provider_id) values ($1, 'phone', 'new-google-phone')`, [NEW.id]);
check(
  "a post-migration OAuth account with a confirmed phone is not a trusted mobile identity",
  !(await as("service", `select public.mobile_identity_is_active($1) as v`, [NEW.id])).rows[0].v,
);
check(
  "a post-migration OAuth account cannot self-register without a server signup intent",
  (await as("service", `select public.register_mobile_identity($1) as v`, [NEW.id])).rows[0].v === false,
);
check(
  "the common require_user gate rejects the post-migration OAuth account",
  !(await as(NEW, `select public.require_user()`)).ok,
);

// 10. Before User Created hook: phone accounts only.
const hook = async (user) =>
  (
    await su(`select public.hook_before_user_created($1::jsonb) as v`, [
      JSON.stringify({ metadata: { name: "before-user-created" }, user }),
    ])
  ).rows[0].v;
check(
  "hook lets a phone sign-up through",
  JSON.stringify(await hook({ phone: "989121234567", app_metadata: { provider: "phone" } })) ===
    "{}",
);
check(
  "hook refuses a first Google sign-in",
  (await hook({ email: "n@gmail.com", app_metadata: { provider: "google" } })).error?.http_code ===
    403,
);
check(
  "hook refuses an email sign-up",
  (await hook({ email: "n@example.com", app_metadata: { provider: "email" } })).error?.http_code ===
    403,
);
check(
  "users cannot call the hook",
  !(await as(X, `select public.hook_before_user_created('{}')`)).ok,
);
check("users cannot read the guard table", !(await as(X, `select * from auth_otp_guard`)).ok);

console.log(failures ? `${failures} CHECK(S) FAILED` : "ALL CHECKS PASSED");
process.exitCode = failures ? 1 : 0;
