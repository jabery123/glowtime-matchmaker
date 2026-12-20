// Numbering: named after chain proposal 0009; on the main migration path (PR #9) it is 0011_*.sql.
// Applies drizzle/migrations 0000-0009 to an in-memory PostgreSQL (PGlite) and checks account bookings:
// the booking is tied to the real customer, nobody can spoof or read another customer's bookings, the
// profile must be complete, guest bookings keep working unlinked, cancellation follows the salon's rule and
// the no-overlap rule still holds. Plain PostgreSQL with auth/storage stand-ins; NOT real Supabase.
// Run from a scratch folder:  npm i @electric-sql/pglite  &&  node check-0009.mjs <repo>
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

const SVC = "c0000000-0000-0000-0000-000000000001";
const SP = "d0000000-0000-0000-0000-000000000001";
const items = (start) =>
  JSON.stringify([
    {
      service_id: SVC,
      specialist_id: SP,
      start_min: start,
      end_min: start + 45,
      busy_end_min: start + 55,
      price: 350000,
    },
  ]);
const DAY = (await superuser(`select (public.salon_local_now()::date + 2)::text d`)).rows[0].d;
const asServer = async (sql, params) =>
  superuser(sql, params).then(
    (r) => ({ ok: true, rows: r.rows }),
    (e) => ({ ok: false, err: e.message, code: e.code }),
  );
const accountBooking = (who, start) =>
  asServer(`select public.create_customer_booking($1,$2::date,$3,$4::jsonb) c`, [
    A,
    DAY,
    who.id,
    items(start),
  ]);

console.log("1. A customer signs up and has a profile, without any salon membership");
allowed(
  "the customer creates their own profile",
  await as(
    C1,
    `insert into profiles (user_id, full_name, phone) values ($1,'مشتری یک','09121111111') returning user_id`,
    [C1.id],
  ),
);
check(
  "the customer belongs to no salon",
  (await superuser(`select count(*) n from salon_members where user_id=$1`, [C1.id])).rows[0].n ==
    0,
);

console.log("2-3. A signed-in customer books; the booking carries their real id and profile");
const b1 = await accountBooking(C1, 600);
check("the account booking is created", b1.ok, b1);
const row = (await superuser(`select * from bookings where code=$1`, [b1.rows?.[0]?.c])).rows[0];
check("it is linked to the customer's user id", row?.customer_user_id === C1.id, row);
check(
  "name and phone are the profile's, not anything the browser sent",
  row?.customer_name === "مشتری یک" && row?.customer_phone === "09121111111",
);
const mine = await as(C1, `select * from public.my_bookings()`);
check(
  "the customer sees it with salon and service details",
  mine.ok &&
    mine.n === 1 &&
    mine.rows[0].salon_slug === "negar" &&
    mine.rows[0].items[0].service === "کوتاهی مو",
  mine,
);
check(
  "an upcoming booking is not past and can be cancelled",
  mine.rows[0].is_past === false && mine.rows[0].can_cancel === true,
);

console.log("4. Customers never see each other's bookings");
await as(C2, `insert into profiles (user_id, full_name) values ($1,'مشتری دو')`, [C2.id]);
check(
  "another customer's list is empty",
  (await as(C2, `select * from public.my_bookings()`)).n === 0,
);
refused(
  "another customer cannot read the row",
  await as(C2, `select id from bookings where id=$1`, [row.id]),
);
refused(
  "nor its items",
  await as(C2, `select id from booking_items where booking_id=$1`, [row.id]),
);
refused(
  "nor the first customer's profile",
  await as(C2, `select user_id from profiles where user_id=$1`, [C1.id]),
);

console.log("5. customer_user_id cannot be spoofed");
refused(
  "a customer cannot move a booking to another account",
  await as(C1, `update bookings set customer_user_id=$2 where id=$1 returning id`, [row.id, C2.id]),
);
refused(
  "a customer cannot insert a booking directly",
  await as(
    C2,
    `insert into bookings (salon_id, code, customer_name, customer_phone, day, customer_user_id) values ($1,'ZZZZZZ','x','09120000000',$2,$3) returning id`,
    [A, DAY, C1.id],
  ),
);
refused(
  "a customer cannot call the account-booking function (server only)",
  await as(C2, `select public.create_customer_booking($1,$2::date,$3,$4::jsonb)`, [
    A,
    DAY,
    C1.id,
    items(900),
  ]),
);
refused(
  "nor the guest-booking function",
  await as(C2, `select public.create_booking($1,$2::date,'x','09120000000',$3::jsonb)`, [
    A,
    DAY,
    items(900),
  ]),
);

console.log("6. No account booking without the needed profile details");
const noPhone = await accountBooking(C2, 900);
check(
  "a profile without a mobile is refused",
  !noPhone.ok && /profile incomplete/.test(noPhone.err),
  noPhone,
);
const noProfile = await accountBooking(OB, 900);
check(
  "an account without a profile is refused",
  !noProfile.ok && /profile incomplete/.test(noProfile.err),
  noProfile,
);
await superuser(
  `update platform_settings set value='true'::jsonb where key='booking_requires_verified_phone'`,
);
const unverified = await accountBooking(C1, 900);
check("with verification switched on, an unverified mobile is refused", !unverified.ok, unverified);
await superuser(
  `update platform_settings set value='false'::jsonb where key='booking_requires_verified_phone'`,
);

console.log("7. Guest bookings keep working and stay unlinked");
const guest = await asServer(
  `select public.create_booking($1,$2::date,'مهمان','09121111111',$3::jsonb) c`,
  [A, DAY, items(1000)],
);
check("a guest booking is created", guest.ok, guest);
check(
  "it is linked to no account, even with the same mobile as a customer",
  (await superuser(`select customer_user_id from bookings where code=$1`, [guest.rows[0].c]))
    .rows[0].customer_user_id === null &&
    (await as(C1, `select * from public.my_bookings()`)).n === 1,
);

console.log("8. Cancellation follows the salon's rule");
check(
  "another customer cannot cancel it",
  (await one(C2, `select public.cancel_my_booking($1) r`, [row.id])).r === "not_found",
);
await superuser(`update salons set customer_cancel_min_before=10080 where id=$1`, [A]);
check(
  "inside the salon's cut-off the customer cannot cancel",
  (await one(C1, `select public.cancel_my_booking($1) r`, [row.id])).r === "too_late" &&
    (await as(C1, `select can_cancel from public.my_bookings()`)).rows[0].can_cancel === false,
);
await superuser(`update salons set customer_cancel_min_before=120 where id=$1`, [A]);
check(
  "before the cut-off the customer cancels",
  (await one(C1, `select public.cancel_my_booking($1) r`, [row.id])).r === "cancelled",
);
check(
  "the booking is cancelled and its time freed",
  (await superuser(`select status from bookings where id=$1`, [row.id])).rows[0].status ===
    "cancelled" &&
    (
      await superuser(`select bool_or(is_active) a from booking_items where booking_id=$1`, [
        row.id,
      ])
    ).rows[0].a === false,
);
check(
  "a cancelled booking cannot be cancelled again",
  (await one(C1, `select public.cancel_my_booking($1) r`, [row.id])).r === "not_cancellable",
);
refused(
  "a customer cannot change the status directly",
  await as(C1, `update bookings set status='confirmed' where id=$1 returning id`, [row.id]),
);
refused(
  "nor through the manager's status function",
  await as(C1, `select 1 from (select public.set_booking_status($1,'cancelled') ok) x where ok`, [
    row.id,
  ]),
);

console.log("9. The no-overlap rule still holds for account bookings");
const again = await accountBooking(C1, 600);
check("the freed time can be booked again", again.ok, again);
const clash = await accountBooking(C1, 620);
check(
  "an overlapping booking for the same specialist is refused",
  !clash.ok && clash.code === "23P01",
  clash,
);
const clashGuest = await asServer(
  `select public.create_booking($1,$2::date,'مهمان','09129999999',$3::jsonb)`,
  [A, DAY, items(630)],
);
check(
  "also when a guest tries the same time",
  !clashGuest.ok && clashGuest.code === "23P01",
  clashGuest,
);

console.log("10. Salons do not see each other's customers or bookings");
const SB2 = (
  await superuser(
    `insert into salons (name, slug, status) values ('سالن ب','b-salon','approved') returning id`,
  )
).rows[0].id;
await superuser(
  `insert into salon_members (salon_id,email,role,status,user_id) values ($1,$2,'owner','active',$3)`,
  [SB2, OB.email, OB.id],
);
refused(
  "another salon's manager cannot read the booking",
  await as(OB, `select id from bookings where salon_id=$1`, [A]),
);
refused("nor its items", await as(OB, `select id from booking_items where salon_id=$1`, [A]));
refused(
  "nor the customer's profile",
  await as(OB, `select user_id from profiles where user_id=$1`, [C1.id]),
);
check(
  "the salon's own manager sees its booking (0003) but not the customer's profile",
  (await as(MA, `select id from bookings where code=$1`, [again.rows[0].c])).n === 1 &&
    (await as(MA, `select user_id from profiles where user_id=$1`, [C1.id])).n === 0,
);
await superuser(`update salons set status='suspended' where id=$1`, [A]);
const closed = await accountBooking(C1, 1100);
check("a salon that is not open takes no account booking", !closed.ok, closed);
await superuser(`update salons set status='approved', show_durations=false where id=$1`, [A]);
const hidden = (
  await as(C1, `select end_min, items from public.my_bookings() where status='confirmed'`)
).rows[0];
check(
  "when the salon hides durations, the customer's list has no end times",
  hidden.end_min === null && hidden.items[0].end === null,
  hidden,
);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
