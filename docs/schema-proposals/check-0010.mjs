// Numbering: named after chain proposal 0010; on the main migration path (PR #9) it is 0012_*.sql.
// Applies drizzle/migrations 0000-0010 to an in-memory PostgreSQL (PGlite) and checks the salon's
// operating schedule: weekly hours with several windows, closed weekdays, specialist hours inside the
// salon's hours, specialist leave, salon holidays, bookings outside open time, cross-salon denial and
// compatibility with existing bookings and parallel services. Plain PostgreSQL with auth stand-ins;
// NOT real Supabase.
// Run from a scratch folder:  npm i @electric-sql/pglite  &&  node check-0010.mjs <repo>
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
const dayPlus = async (d) =>
  (await superuser(`select ($1::date + $2::int)::text d`, [DAY, d])).rows[0].d;
const D0 = DAY;
const D1 = await dayPlus(1);
const D3 = await dayPlus(3);
const wd = async (d) =>
  (await superuser(`select extract(dow from $1::date)::int w`, [d])).rows[0].w;
const W0 = await wd(D0);
const W1 = await wd(D1);
const guest = (day, start, extra = []) =>
  asServer(`select public.create_booking($1,$2::date,'مهمان','09120000000',$3::jsonb) c`, [
    A,
    day,
    JSON.stringify([...JSON.parse(items(start)), ...extra]),
  ]);
const win = (...pairs) => JSON.stringify(pairs.map(([start, end]) => ({ start, end })));

console.log("0. Existing salons are unchanged until a manager turns the hours on");
const before = await guest(D0, 1230);
check("a booking at 20:30 works while the salon's hours are off", before.ok, before);

console.log("1-3. Weekly hours, several windows a day, closed weekdays");
for (let w = 0; w < 7; w++)
  if (w !== W0)
    await as(MA, `select public.replace_salon_weekday_hours($1,$2::smallint,'[]'::jsonb)`, [A, w]);
allowed(
  "the manager sets two windows on one weekday",
  await as(MA, `select public.replace_salon_weekday_hours($1,$2::smallint,$3::jsonb) is null x`, [
    A,
    W0,
    win([540, 720], [840, 1200]),
  ]),
);
refused(
  "overlapping windows are refused",
  await as(MA, `select public.replace_salon_weekday_hours($1,$2::smallint,$3::jsonb)`, [
    A,
    W0,
    win([540, 720], [700, 800]),
  ]),
);
allowed(
  "the manager turns the hours on",
  await as(MA, `select public.set_salon_hours_enabled($1,true) is null x`, [A]),
);
const normal = await guest(D0, 600);
check("a booking inside the first window works", normal.ok, normal);
const second = await guest(D0, 900);
check("a booking inside the second window works", second.ok, second);
const gap = await guest(D0, 700);
check("a booking crossing the midday break is refused", !gap.ok && gap.code === "23514", gap);
const closedDay = await guest(D1, 600);
check(
  "a weekday without windows is closed",
  !closedDay.ok && closedDay.code === "23514",
  closedDay,
);

console.log("4. Specialist hours stay inside the salon's hours");
refused(
  "weekly hours starting before the salon opens are refused",
  await as(MA, `select public.replace_weekday_hours($1,$2,$3::smallint,$4::jsonb)`, [
    A,
    SP,
    W0,
    win([480, 600]),
  ]),
);
allowed(
  "weekly hours inside the salon's windows are saved",
  await as(MA, `select public.replace_weekday_hours($1,$2,$3::smallint,$4::jsonb) is null x`, [
    A,
    SP,
    W0,
    win([540, 720], [840, 1100]),
  ]),
);
refused(
  "hours on a closed weekday are refused",
  await as(MA, `select public.replace_weekday_hours($1,$2,$3::smallint,$4::jsonb)`, [
    A,
    SP,
    W1,
    win([600, 700]),
  ]),
);
refused(
  "dated hours on a closed date are refused",
  await as(MA, `select public.set_day_hours($1,$2,array[$3::date],$4::jsonb)`, [
    A,
    SP,
    D1,
    win([600, 700]),
  ]),
);

console.log("5-6. Specialist leave (full day, part of a day) blocks booking time");
await superuser(
  `insert into time_off (salon_id, specialist_id, day, start_min, end_min, reason) values ($1,$2,$3,0,1440,'x'), ($1,$2,$4,600,720,'y')`,
  [A, SP, D3, D0],
);
const busy = (
  await as(
    null,
    `select day::text d, start_min s, end_min e from public.get_busy_intervals($1,$2::date,$3::date) where specialist_id=$4`,
    [A, D0, D3, SP],
  )
).rows;
check(
  "a full-day leave makes the whole day busy",
  busy.some((b) => b.d === D3 && b.s === 0 && b.e === 1440),
  busy,
);
check(
  "a partial leave makes only those hours busy",
  busy.some((b) => b.d === D0 && b.s === 600 && b.e === 720),
  busy,
);
refused(
  "the public does not see leave reasons",
  await as(null, `select reason from time_off where salon_id=$1`, [A]),
);

console.log("7. Salon holidays and closures");
allowed(
  "the manager adds a whole-day holiday over a date range",
  await as(MA, `select public.add_salon_closure($1,$2::date,$3::date,0,1440,'نوروز') id`, [
    A,
    D0,
    D1,
  ]),
);
const holiday = await guest(D0, 900);
check(
  "no booking on a holiday, even inside opening hours",
  !holiday.ok && holiday.code === "23514",
  holiday,
);
const pub = (
  await as(
    null,
    `select day::text d, start_min s, end_min e from public.get_salon_closed_intervals($1,$2::date,$3::date)`,
    [A, D0, D3],
  )
).rows;
check(
  "the public engine reads the closed dates (2 days of the range)",
  pub.length === 2 && pub[0].s === 0,
  pub,
);
refused(
  "but not the closure's internal reason",
  await as(null, `select reason from salon_closures`),
);
refused("nor does a signed-in customer", await as(C1, `select reason from salon_closures`));
await as(MA, `select public.set_salon_hours_enabled($1,false)`, [A]);
const offHoliday = await guest(D0, 1230);
check("a holiday applies even while weekly hours are off", !offHoliday.ok, offHoliday);
await as(MA, `select public.set_salon_hours_enabled($1,true)`, [A]);
const hid = (await superuser(`select id from salon_closures where salon_id=$1`, [A])).rows[0].id;
allowed(
  "the manager removes it",
  await as(MA, `select 1 x from (select public.remove_salon_closure($1,$2) ok) t where ok`, [
    A,
    hid,
  ]),
);
await as(MA, `select public.add_salon_closure($1,$2::date,$2::date,840,960,'جلسه')`, [A, D0]);
const partClosed = await guest(D0, 870);
check("a partial closure blocks its hours", !partClosed.ok, partClosed);
const afterPart = await guest(D0, 1000);
check("and leaves the rest of the day open", afterPart.ok, afterPart);

console.log("8. Bookings outside operating hours");
const late = await guest(D0, 1230);
check("a booking after closing time is refused", !late.ok && late.code === "23514", late);
const early = await guest(D0, 480);
check("a booking before opening time is refused", !early.ok, early);
const account = await asServer(`select public.create_customer_booking($1,$2::date,$3,$4::jsonb)`, [
  A,
  D0,
  C1.id,
  items(1230),
]);
check("an account booking outside hours is refused too", !account.ok, account);

console.log("9. Other salons and customers cannot change or read the schedule");
await superuser(
  `insert into salons (id, name, slug, status) values ('a0000000-0000-0000-0000-0000000000b2','ب','salon-b2','approved')`,
);
await superuser(
  `insert into salon_members (salon_id,email,role,status,user_id) values ('a0000000-0000-0000-0000-0000000000b2',$1,'owner','active',$2)`,
  [OB.email, OB.id],
);
for (const [who, label] of [
  [OB, "another salon's manager"],
  [C1, "a customer"],
  [null, "an anonymous visitor"],
]) {
  refused(
    `${label} cannot change the weekly hours`,
    await as(who, `select public.replace_salon_weekday_hours($1,$2::smallint,'[]'::jsonb)`, [
      A,
      W0,
    ]),
  );
  refused(
    `${label} cannot turn the hours off`,
    await as(who, `select public.set_salon_hours_enabled($1,false)`, [A]),
  );
  refused(
    `${label} cannot add a holiday`,
    await as(who, `select public.add_salon_closure($1,$2::date,$2::date,0,1440,'')`, [A, D3]),
  );
  refused(
    `${label} cannot remove a holiday`,
    await as(
      who,
      `select 1 from (select public.remove_salon_closure($1,id) ok from salon_closures) t where ok`,
      [A],
    ),
  );
  refused(
    `${label} cannot write the hours table`,
    await as(
      who,
      `insert into salon_hours (salon_id, weekday, start_min, end_min) values ($1,1,0,1440) returning id`,
      [A],
    ),
  );
}
refused(
  "another salon's manager does not see this salon's closures",
  await as(OB, `select id from salon_closures where salon_id=$1`, [A]),
);
check(
  "the salon is untouched by those attempts",
  (await superuser(`select operating_hours_enabled e from salons where id=$1`, [A])).rows[0].e ===
    true &&
    (await superuser(`select count(*)::int n from salon_hours where salon_id=$1`, [A])).rows[0]
      .n === 2 &&
    (await superuser(`select count(*)::int n from salon_closures where salon_id=$1`, [A])).rows[0]
      .n === 1,
);
check(
  "a manager's own salon is not changed by another salon's manager either way",
  (await as(OB, `select public.salon_open_between($1,$2::date,1230,1275) o`, [A, D0])).rows[0].o ===
    false,
);

console.log("10. Existing bookings and parallel services");
check(
  "the booking made before the hours were turned on stays confirmed",
  (await superuser(`select status from bookings where code=$1`, [before.rows[0].c])).rows[0]
    .status === "confirmed",
);
const parallel = await guest(D0, 1060, [
  {
    service_id: "c0000000-0000-0000-0000-000000000004",
    specialist_id: "d0000000-0000-0000-0000-000000000003",
    start_min: 1060,
    end_min: 1120,
    busy_end_min: 1130,
    price: 400000,
  },
]);
check(
  "two parallel services with two specialists inside open time are booked",
  parallel.ok,
  parallel,
);
const clash = await guest(D0, 600);
check(
  "the no-overlap rule still refuses a taken specialist time",
  !clash.ok && clash.code === "23P01",
  clash,
);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
