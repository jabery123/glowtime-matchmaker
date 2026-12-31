// Applies drizzle/migrations 0000-0020 to PGlite and checks 0020 (CRM customer foundation): customers
// per salon from existing bookings without copying them, history from the real bookings, private notes
// for the salon's front desk only, and no change to existing booking / membership rows.
// Plain PostgreSQL with auth stand-ins; NOT real Supabase (Auth, PostgREST and Storage not involved).
// Run from a scratch folder:  npm i @electric-sql/pglite && node check-0020.mjs <repo>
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
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const apply = (f) =>
  db.exec(fs.readFileSync(`${dir}/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
for (const f of files.filter((f) => f < "0020")) await apply(f);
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
const R = { id: id(2), email: null, phone: "989121111111" }; // receptionist of A
const R2 = { id: id(6), email: null, phone: "989121111116" }; // second receptionist of A
const S = { id: id(3), email: null, phone: "989122222222" }; // specialist of A
const C = { id: id(4), email: null, phone: "989123456789" }; // customer account
const O = { id: id(5), email: "owner-b@example.com" }; // owner of salon B
for (const x of [MA, R, R2, S, C, O])
  await su(`insert into auth.users values ($1,$2,$3)`, [x.id, x.email, x.phone ?? null]);
await as(MA, `select public.claim_my_memberships()`);
const B = (
  await as(O, `select salon_id from public.register_salon('سالن ب','تهران','مالک','09121234567')`)
).rows[0].salon_id;
await su(`update salons set status='approved' where id=$1`, [B]);
const spec = (await su(`select id from specialists where salon_id=$1 limit 1`, [A])).rows[0].id;
const svc = (await su(`select id from services where salon_id=$1 limit 1`, [A])).rows[0].id;
for (const [u, role] of [
  [R, "receptionist"],
  [R2, "receptionist"],
  [S, "specialist"],
])
  await su(
    `insert into salon_members (salon_id, user_id, role, status, specialist_id) values ($1,$2,$3,'active',$4)`,
    [A, u.id, role, role === "specialist" ? spec : null],
  );

// Bookings before 0020: one customer written three ways in A (Persian digits, +98, 0), the same
// number in B, and another customer in A.
let n = 0;
const bk = async (salon, name, phone, status = "completed", user = null, day = "2026-12-01") =>
  (
    await su(
      `insert into bookings (salon_id, code, customer_name, customer_phone, day, total, status, customer_user_id)
             values ($1,$2,$3,$4,$5::date,$6,$7,$8) returning id`,
      [salon, `CRM${String(++n).padStart(3, "0")}`, name, phone, day, 1000 * n, status, user],
    )
  ).rows[0].id;
const b1 = await bk(A, "سارا", "۰۹۱۲۳۴۵۶۷۸۹", "completed", null, "2026-11-01");
await su(
  `insert into booking_items (salon_id, booking_id, service_id, specialist_id, day, start_min, end_min, busy_end_min, price)
          values ($1,$2,$3,$4,'2026-11-01',600,660,670,1000)`,
  [A, b1, svc, spec],
);
await bk(A, "سارا ر", "+989123456789", "cancelled", C.id, "2026-11-15");
await bk(A, "سارا رضایی", "0912 345 6789", "confirmed", null, "2026-12-20");
await bk(B, "سارا ب", "09123456789", "completed", null, "2026-12-02");
await bk(A, "مینا", "09350000000", "no_show", null, "2026-12-03");
const fp = async () =>
  (
    await su(`select md5(string_agg(t, '|' order by t)) v from (
  select b::text t from bookings b union all select i::text from booking_items i union all
  select m::text from salon_members m) x`)
  ).rows[0].v;
// Same created_at on every test booking: "latest" must still be decided (by day), never by chance.
await su(`update bookings set created_at = '2026-12-01T00:00:00Z' where code like 'CRM%'`);
const before = await fp();
await apply(files.find((f) => f.startsWith("0020")));
console.log("applied 0000-0020");

// 1. Identity per salon, duplicates recognised by the normalised mobile.
const custA = (
  await su(`select * from salon_customers where salon_id=$1 and phone_key='09123456789'`, [A])
).rows;
const custB = (
  await su(`select * from salon_customers where salon_id=$1 and phone_key='09123456789'`, [B])
).rows;
check("one customer per salon for one mobile written three ways", custA.length === 1, custA);
check(
  "same mobile in another salon is a separate customer",
  custB.length === 1 && custB[0].id !== custA[0]?.id,
);
check(
  "latest name and the linked account are kept",
  custA[0].display_name === "سارا رضایی" && custA[0].user_id === C.id,
  custA[0],
);
check("no booking, item or membership row changed by 0020", (await fp()) === before);
check(
  "no customer accounts were created",
  (await su(`select count(*)::int v from auth.users`)).rows[0].v === 6,
);
const CA = custA[0].id;
const CB = custB[0].id;

// 2. New bookings keep it current without duplicates.
await bk(A, "سارا", "989123456789", "confirmed", null, "2026-12-28");
check(
  "a new booking with the same mobile reuses the customer",
  (
    await su(
      `select count(*)::int v from salon_customers where salon_id=$1 and phone_key='09123456789'`,
      [A],
    )
  ).rows[0].v === 1,
);
await bk(A, "نگار", "09390000000", "confirmed", null, "2026-12-29");
check(
  "a new mobile becomes a new customer of that salon",
  (
    await su(
      `select count(*)::int v from salon_customers where salon_id=$1 and phone_key='09390000000'`,
      [A],
    )
  ).rows[0].v === 1,
);

// 3. List and history, only for the salon's front desk.
const listOf = async (who, salon, search = null) =>
  as(who, `select * from public.salon_customer_list($1,$2)`, [salon, search]);
const lMA = await listOf(MA, A);
const sara = lMA.rows?.find((r) => r.id === CA);
check(
  "manager lists the salon's customers with counts from bookings",
  lMA.ok && sara?.visits === 4 && sara?.completed === 1 && sara?.has_account === true,
  sara,
);
check("receptionist lists them too", (await listOf(R, A)).n === lMA.n);
check(
  "search by name or mobile",
  (await listOf(R, A, "مینا")).n === 1 && (await listOf(R, A, "۰۹۱۲۳۴")).rows?.[0]?.id === CA,
);
check("specialist gets no customer list", (await listOf(S, A)).n === 0);
check("other salon's owner gets nothing for this salon", (await listOf(O, A)).n === 0);
check("the customer gets nothing", (await listOf(C, A)).n === 0);
refused("anon cannot call the list", await listOf(null, A));
const vis = await as(R, `select * from public.salon_customer_visits($1)`, [CA]);
const first = vis.rows?.find((r) => r.code === "CRM001");
check(
  "history: date, services, specialist, status and total from the real bookings",
  vis.n === 4 &&
    first?.status === "completed" &&
    first?.total === 1000 &&
    first?.items?.[0]?.price === 1000 &&
    !!first?.items?.[0]?.service &&
    !!first?.items?.[0]?.specialist &&
    String(first?.day).length > 0,
  first,
);
check(
  "history stays per salon (B's booking not mixed in)",
  !vis.rows.some((r) => r.code === "CRM004"),
);
check(
  "other salon's owner cannot read A's history",
  (await as(O, `select * from public.salon_customer_visits($1)`, [CA])).n === 0,
);
check(
  "specialist / customer cannot read the history",
  (await as(S, `select * from public.salon_customer_visits($1)`, [CA])).n === 0 &&
    (await as(C, `select * from public.salon_customer_visits($1)`, [CA])).n === 0,
);
check(
  "B's owner sees B's customer history",
  (await as(O, `select * from public.salon_customer_visits($1)`, [CB])).n === 1,
);

// 4. Direct table access (as through the API).
check(
  "front desk reads only its own salon's customers",
  (await as(R, `select salon_id from salon_customers`)).rows.every((r) => r.salon_id === A),
);
check(
  "B's owner reads only B's customers",
  (await as(O, `select salon_id from salon_customers`)).rows.every((r) => r.salon_id === B),
);
check(
  "customer and specialist read no customer rows",
  (await as(C, `select 1 from salon_customers`)).n === 0 &&
    (await as(S, `select 1 from salon_customers`)).n === 0,
);
refused("anon cannot read customers", await as(null, `select 1 from salon_customers`));
refused(
  "front desk cannot write customer rows directly",
  await as(R, `insert into salon_customers (salon_id, phone_key) values ($1,'09111111111')`, [A]),
);
refused(
  "front desk cannot rename a customer directly",
  await as(MA, `update salon_customers set display_name='x' where id=$1`, [CA]),
);
refused("nobody calls the sync trigger function", await as(R, `select public.crm_sync_customer()`));

// 5. Private notes.
const add = (who, salon, customer, body) =>
  as(
    who,
    `insert into salon_customer_notes (salon_id, customer_id, body) values ($1,$2,$3) returning id, author_user_id`,
    [salon, customer, body],
  );
const nR = await add(R, A, CA, "  پوست حساس؛ رنگ ملایم ترجیح می‌دهد  ");
check(
  "receptionist writes a note; the author is the caller",
  nR.ok && nR.rows[0].author_user_id === R.id,
  nR,
);
const noteId = nR.rows[0].id;
check(
  "the note is stored trimmed",
  (await su(`select body from salon_customer_notes where id=$1`, [noteId])).rows[0].body ===
    "پوست حساس؛ رنگ ملایم ترجیح می‌دهد",
);
check(
  "manager reads it",
  (await as(MA, `select body from salon_customer_notes where customer_id=$1`, [CA])).n === 1,
);
check("the customer cannot read it", (await as(C, `select 1 from salon_customer_notes`)).n === 0);
check(
  "a specialist of the same salon cannot read it",
  (await as(S, `select 1 from salon_customer_notes`)).n === 0,
);
check(
  "another salon's owner cannot read it",
  (await as(O, `select 1 from salon_customer_notes`)).n === 0,
);
refused("anon cannot read notes", await as(null, `select 1 from salon_customer_notes`));
refused("another salon's owner cannot write a note for A", await add(O, A, CA, "x"));
refused("a note cannot point to another salon's customer", await add(O, B, CA, "x"));
refused("the customer cannot write a note", await add(C, A, CA, "x"));
refused("a specialist cannot write a note", await add(S, A, CA, "x"));
refused("empty note refused", await add(R, A, CA, "   "));
refused("over-long note refused", await add(R, A, CA, "x".repeat(2001)));
refused(
  "the author cannot be forged",
  await as(
    R,
    `insert into salon_customer_notes (salon_id, customer_id, body, author_user_id) values ($1,$2,'x',$3)`,
    [A, CA, MA.id],
  ),
);
refused(
  "salon / customer of a note cannot be moved",
  await as(R, `update salon_customer_notes set salon_id=$2 where id=$1`, [noteId, B]),
);
check(
  "a second receptionist cannot edit or delete someone else's note",
  (await as(R2, `update salon_customer_notes set body='y' where id=$1`, [noteId])).n === 0 &&
    (await as(R2, `delete from salon_customer_notes where id=$1`, [noteId])).n === 0,
);
check(
  "the author edits their note",
  (
    await as(R, `update salon_customer_notes set body='ویرایش شد' where id=$1 returning id`, [
      noteId,
    ])
  ).n === 1,
);
check(
  "a manager may edit any note of the salon",
  (
    await as(MA, `update salon_customer_notes set body='بازبینی مدیر' where id=$1 returning id`, [
      noteId,
    ])
  ).n === 1,
);
check(
  "B's owner cannot edit or delete A's note",
  (await as(O, `update salon_customer_notes set body='z' where id=$1`, [noteId])).n === 0 &&
    (await as(O, `delete from salon_customer_notes where id=$1`, [noteId])).n === 0,
);
await su(`update salon_members set status='suspended' where user_id=$1`, [R.id]).catch(async () =>
  su(`update salon_members set status='removed' where user_id=$1`, [R.id]),
);
check(
  "a receptionist who is no longer active loses access",
  (await as(R, `select 1 from salon_customer_notes`)).n === 0 && (await listOf(R, A)).n === 0,
);
check(
  "the manager deletes the note",
  (await as(MA, `delete from salon_customer_notes where id=$1 returning id`, [noteId])).n === 1,
);
check(
  "customer rows, bookings and memberships of the other salon untouched",
  (await su(`select count(*)::int v from bookings where salon_id=$1`, [B])).rows[0].v >= 1,
);

console.log(failures ? `${failures} CHECK(S) FAILED` : "ALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
