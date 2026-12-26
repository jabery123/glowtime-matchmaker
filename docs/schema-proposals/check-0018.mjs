// Applies drizzle/migrations 0000-0018 to PGlite and checks 0018: the receptionist front desk
// (reads its own salon's bookings, moves a booking's status, nothing else) and invite_member_user
// (inviting an account by user id with invite_member's rules, accepted by that account only).
// Plain PostgreSQL with auth stand-ins; NOT real Supabase (Auth, PostgREST and Storage not involved).
// Run from a scratch folder:  npm i @electric-sql/pglite && node check-0018.mjs <repo>
// Exit code 1 when a check fails.
import fs from "fs";

const repo = process.argv[2] ?? ".";
const { PGlite } = await import("@electric-sql/pglite");
const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
const db = new PGlite({ extensions: { btree_gist, pgcrypto } });

await db.exec(`
create schema extensions; create schema auth; create schema storage;
create extension pgcrypto with schema extensions;
create role anon; create role authenticated; create role service_role;
create table auth.users (id uuid primary key, email text, phone text);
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
for (const f of fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
}
console.log("applied 0000-0018");

const su = (sql, params = []) => db.query(sql, params);
async function as(who, sql, params = []) {
  const claims = who
    ? JSON.stringify({ sub: who.id, email: who.email ?? undefined, phone: who.phone ?? undefined })
    : "";
  await db.exec(
    `reset role; select set_config('request.jwt.claims', '${claims}', false); set role ${who ? "authenticated" : "anon"};`,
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
const refused = (name, r, code) => check(name, !r.ok && (!code || r.code === code), r);
const val = async (who, sql, params) => (await as(who, sql, params)).rows?.[0]?.v;

const A = "a0000000-0000-0000-0000-000000000001"; // seed salon, approved
const id = (n) => `e0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const MA = {
  id: id(1),
  email: (await su(`select email from salon_members where salon_id=$1`, [A])).rows[0].email,
};
const R = { id: id(2), email: null, phone: "989121111111" }; // mobile-only account
const S = { id: id(3), email: null, phone: "989122222222" };
const X = { id: id(4), email: "stranger@example.com" };
const O = { id: id(5), email: "owner-b@example.com" };
for (const x of [MA, R, S, X, O])
  await su(`insert into auth.users values ($1,$2,$3)`, [x.id, x.email, x.phone ?? null]);
await as(MA, `select public.claim_my_memberships()`);
check(
  "seed manager is a manager of A",
  (await val(MA, `select public.is_salon_manager($1) v`, [A])) === true,
);

// A booking in A, and a second approved salon B (owner O) with its own booking.
const B = (
  await as(O, `select salon_id from public.register_salon('سالن ب','تهران','مالک','09121234567')`)
).rows[0].salon_id;
await su(`update salons set status='approved' where id=$1`, [B]);
const bk = async (salon, code) =>
  (
    await su(
      `insert into bookings (salon_id, code, customer_name, customer_phone, day, total) values ($1,$2,'مشتری','09120000000', current_date + 3, 1000) returning id`,
      [salon, code],
    )
  ).rows[0].id;
const BA = await bk(A, "AAAAAA");
const BB = await bk(B, "BBBBBB");

// invite_member_user rules
refused(
  "anon cannot invite",
  await as(null, `select public.invite_member_user($1,$2,'receptionist')`, [A, R.id]),
);
refused(
  "a stranger cannot invite",
  await as(X, `select public.invite_member_user($1,$2,'receptionist')`, [A, R.id]),
  "42501",
);
refused(
  "a manager cannot invite a manager (owner only)",
  await as(MA, `select public.invite_member_user($1,$2,'manager')`, [A, S.id]),
  "42501",
);
refused(
  "unknown account refused",
  await as(MA, `select public.invite_member_user($1,$2,'receptionist')`, [A, id(99)]),
  "22023",
);
refused(
  "specialist invite needs the specialist",
  await as(MA, `select public.invite_member_user($1,$2,'specialist')`, [A, S.id]),
  "22023",
);
const inv = await as(MA, `select public.invite_member_user($1,$2,'receptionist') v`, [A, R.id]);
check("manager invites a mobile-only account as receptionist", inv.ok, inv);
refused(
  "second live invitation for the same account refused",
  await as(MA, `select public.invite_member_user($1,$2,'receptionist')`, [A, R.id]),
  "23505",
);
const row = (
  await su(`select user_id, email, status, invited_by from salon_members where id=$1`, [
    inv.rows[0].v,
  ])
).rows[0];
check(
  "invitation is tied to the account id, no email, invited_by = caller",
  row.user_id === R.id &&
    row.email === null &&
    row.status === "invited" &&
    row.invited_by === MA.id,
  row,
);
const ev = (
  await su(`select actor_user_id, action from salon_member_events where member_id=$1`, [
    inv.rows[0].v,
  ])
).rows[0];
check(
  "history records the inviting manager",
  ev?.actor_user_id === MA.id && ev?.action === "invited",
  ev,
);
check(
  "the invited account sees its invitation",
  (await as(R, `select id from salon_members where status='invited'`)).n === 1,
);
check(
  "another account does not see it",
  (await as(S, `select id from salon_members where status='invited'`)).n === 0,
);
refused(
  "another account cannot accept it",
  await as(S, `select public.respond_to_invitation($1,true)`, [inv.rows[0].v]),
  "42501",
);
check(
  "the invited account accepts",
  (await as(R, `select public.respond_to_invitation($1,true) v`, [inv.rows[0].v])).rows?.[0]?.v ===
    "active",
);

// front desk
check(
  "receptionist is front desk of A",
  (await val(R, `select public.is_salon_front_desk($1) v`, [A])) === true,
);
check(
  "receptionist is not a manager of A",
  (await val(R, `select public.is_salon_manager($1) v`, [A])) === false,
);
check(
  "receptionist reads A's bookings",
  (await as(R, `select id from bookings where salon_id=$1`, [A])).n >= 1,
);
check(
  "receptionist reads A's booking items policy applies",
  (await as(R, `select count(*)::int v from booking_items where salon_id=$1`, [A])).ok,
);
check(
  "receptionist cannot read B's bookings",
  (await as(R, `select id from bookings where id=$1`, [BB])).n === 0,
);
check(
  "receptionist checks a booking in",
  (await val(R, `select public.set_booking_status($1,'checked_in') v`, [BA])) === true,
);
check(
  "receptionist cannot change B's booking",
  (await val(R, `select public.set_booking_status($1,'cancelled') v`, [BB])) === false,
);
refused(
  "receptionist cannot list members",
  await as(R, `select * from public.salon_member_list($1)`, [A]),
  "42501",
);
{
  const r = await as(R, `update salons set name='x' where id=$1`, [A]);
  check("receptionist cannot edit the salon", !r.ok || r.n === 0, r);
}
refused(
  "receptionist cannot invite",
  await as(R, `select public.invite_member_user($1,$2,'receptionist')`, [A, S.id]),
  "42501",
);
check(
  "stranger cannot read A's bookings",
  (await as(X, `select id from bookings where salon_id=$1`, [A])).n === 0,
);
check(
  "manager still changes status",
  (await val(MA, `select public.set_booking_status($1,'completed') v`, [BA])) === true,
);
check(
  "owner of B reads only B",
  (await as(O, `select salon_id from bookings`)).rows.every((r) => r.salon_id === B),
);

// member list shows the mobile for accounts without email
const list = await as(
  MA,
  `select email, role from public.salon_member_list($1) where role='receptionist'`,
  [A],
);
check(
  "member list shows the receptionist's sign-in mobile",
  list.rows?.[0]?.email === "09121111111",
  list,
);
// a removed receptionist loses the front desk
const mid = (await su(`select id from salon_members where user_id=$1`, [R.id])).rows[0].id;
await as(MA, `select public.remove_member($1,'')`, [mid]);
check(
  "removed receptionist loses the front desk",
  (await val(R, `select public.is_salon_front_desk($1) v`, [A])) === false,
);
check(
  "removed receptionist cannot read bookings",
  (await as(R, `select id from bookings where salon_id=$1`, [A])).n === 0,
);

console.log(failures ? `${failures} CHECK(S) FAILED` : "ALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
