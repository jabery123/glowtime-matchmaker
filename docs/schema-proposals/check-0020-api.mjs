// 0020 CRM checks through the real API path: Supabase Auth (GoTrue) issues each person's token and
// PostgREST answers table and RPC calls under that token, as the app and any direct caller would.
// Needs a LOCAL stand-in with migrations 0000-0020 applied (never Staging / Production):
//   SUPABASE_URL (Kong-style base, e.g. http://127.0.0.1:54321), ANON_KEY, SERVICE_KEY, PG_URL.
// Creates its own test users / salon / bookings and removes them at the end. Exit 1 on a failure.
import pg from "pg";

const URL_ = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.ANON_KEY;
const SERVICE = process.env.SERVICE_KEY;
const db = new pg.Client({
  connectionString: process.env.PG_URL ?? "postgres://postgres@127.0.0.1:54329/postgres",
});
await db.connect();
const q = async (sql, params = []) => (await db.query(sql, params)).rows;

let failures = 0;
let passes = 0;
const check = (name, pass, detail = "") => {
  if (pass) passes++;
  else failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${pass ? "" : `  ${detail}`}`);
};

const run = String(Date.now()).slice(-6);
const A = "a0000000-0000-0000-0000-000000000001"; // seed salon
const PW = "Crm-check-2026!";
const mk = async (n) => {
  const phone = `98915${run}${String(n).padStart(2, "0")}`;
  const r = await fetch(`${URL_}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ phone, password: PW, phone_confirm: true }),
  }).then((r) => r.json());
  const t = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ phone, password: PW }),
  }).then((r) => r.json());
  return { id: r.id, token: t.access_token, phone };
};
const users = [];
const OA = await mk(1); // owner of A (test membership)
const RA = await mk(2); // receptionist of A
const SA = await mk(3); // specialist of A
const OB = await mk(4); // owner of B
const C = await mk(5); // customer account
users.push(OA, RA, SA, OB, C);

const B = (
  await q(
    `insert into salons (name, slug, tagline, phone, address, city, status) values ('سالن آزمون ب', $1, '', '', '', 'تهران', 'approved') returning id`,
    [`crm-b-${run}`],
  )
)[0].id;
const spec = (await q(`select id from specialists where salon_id=$1 limit 1`, [A]))[0].id;
const svc = (await q(`select id from services where salon_id=$1 limit 1`, [A]))[0].id;
for (const [u, salon, role] of [
  [OA, A, "owner"],
  [RA, A, "receptionist"],
  [SA, A, "specialist"],
  [OB, B, "owner"],
])
  await q(
    `insert into salon_members (salon_id, user_id, role, status, specialist_id) values ($1,$2,$3,'active',$4)`,
    [salon, u.id, role, role === "specialist" ? spec : null],
  );
const custPhone = `0936${run}0`;
const codes = [];
const book = async (salon, phone, status, day) => {
  const code = `K${run}${codes.length}`;
  codes.push(code);
  const id = (
    await q(
      `insert into bookings (salon_id, code, customer_name, customer_phone, day, total, status) values ($1,$2,'مشتری آزمون',$3,$4::date,2500,$5) returning id`,
      [salon, code, phone, day, status],
    )
  )[0].id;
  if (salon === A)
    await q(
      `insert into booking_items (salon_id, booking_id, service_id, specialist_id, day, start_min, end_min, busy_end_min, price, is_active)
       values ($1,$2,$3,$4,$5::date,540,600,600,2500,false)`,
      [A, id, svc, spec, day],
    );
  return id;
};
await book(A, custPhone, "completed", "2020-01-05");
await book(A, `+98${custPhone.slice(1)}`, "cancelled", "2020-01-06");
await book(B, custPhone, "completed", "2020-01-07");
const fp = async () =>
  (
    await q(
      `select md5(string_agg(t, '|' order by t)) v from (select b::text t from bookings b union all select i::text from booking_items i union all select m::text from salon_members m) x`,
    )
  )[0].v;
const before = await fp();

const api = (who, path, init = {}) =>
  fetch(`${URL_}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${who ? who.token : ANON}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const rpc = (who, fn, args) =>
  api(who, `/rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

const custA = (
  await q(`select id from salon_customers where salon_id=$1 and phone_key=$2`, [A, custPhone])
)[0]?.id;
const custB = (
  await q(`select id from salon_customers where salon_id=$1 and phone_key=$2`, [B, custPhone])
)[0]?.id;
check(
  "1 one customer per salon from bookings written two ways (trigger)",
  !!custA && !!custB && custA !== custB,
);

const listRA = await rpc(RA, "salon_customer_list", { _salon: A, _search: custPhone });
check(
  "2 receptionist lists A's customer with counts from bookings (API)",
  listRA.status === 200 && listRA.body?.[0]?.visits === 2 && listRA.body?.[0]?.completed === 1,
  JSON.stringify(listRA),
);
check(
  "3 B's owner gets nothing for A (API)",
  (await rpc(OB, "salon_customer_list", { _salon: A })).body?.length === 0,
);
check(
  "4 specialist and customer get nothing (API)",
  (await rpc(SA, "salon_customer_list", { _salon: A })).body?.length === 0 &&
    (await rpc(C, "salon_customer_list", { _salon: A })).body?.length === 0,
);
const anonList = await rpc(null, "salon_customer_list", { _salon: A });
check("5 anon cannot call the list RPC", anonList.status >= 400, String(anonList.status));
const visits = await rpc(OA, "salon_customer_visits", { _customer: custA });
check(
  "6 history from the real bookings: status, total, service and specialist (API)",
  visits.status === 200 &&
    visits.body.length === 2 &&
    visits.body.every((v) => v.total === 2500 && v.items?.[0]?.service && v.items?.[0]?.specialist),
  JSON.stringify(visits.body?.[0]),
);
check(
  "7 B's owner cannot read A's history via RPC",
  (await rpc(OB, "salon_customer_visits", { _customer: custA })).body?.length === 0,
);
const rowsRA = await api(RA, `/salon_customers?select=salon_id`);
check(
  "8 direct table read: front desk sees only its salon",
  rowsRA.status === 200 && rowsRA.body.every((r) => r.salon_id === A),
);
check(
  "9 direct table read: B's owner, customer see no A rows",
  (await api(OB, `/salon_customers?salon_id=eq.${A}`)).body?.length === 0 &&
    (await api(C, `/salon_customers`)).body?.length === 0,
);
check(
  "10 anon cannot read the customer table",
  (await api(null, `/salon_customers`)).status >= 400,
);
check(
  "11 front desk cannot write customer rows directly",
  (
    await api(OA, `/salon_customers`, {
      method: "POST",
      body: JSON.stringify({ salon_id: A, phone_key: "09110000000" }),
    })
  ).status >= 400,
);
check(
  "12 nobody calls the sync trigger function",
  (await rpc(RA, "crm_sync_customer", {})).status >= 400,
);

const note = await api(RA, `/salon_customer_notes`, {
  method: "POST",
  body: JSON.stringify({ salon_id: A, customer_id: custA, body: "ترجیح رنگ ملایم" }),
});
check(
  "13 receptionist writes a private note; author = caller (API)",
  note.status === 201 && note.body?.[0]?.author_user_id === RA.id,
  JSON.stringify(note),
);
const noteId = note.body?.[0]?.id;
check(
  "14 owner of A reads it",
  (await api(OA, `/salon_customer_notes?customer_id=eq.${custA}`)).body?.length === 1,
);
check(
  "15 customer, specialist and B's owner cannot read it",
  (await api(C, `/salon_customer_notes`)).body?.length === 0 &&
    (await api(SA, `/salon_customer_notes`)).body?.length === 0 &&
    (await api(OB, `/salon_customer_notes`)).body?.length === 0,
);
check("16 anon cannot read notes", (await api(null, `/salon_customer_notes`)).status >= 400);
const forged = await api(RA, `/salon_customer_notes`, {
  method: "POST",
  body: JSON.stringify({ salon_id: A, customer_id: custA, body: "x", author_user_id: OA.id }),
});
check("17 the author cannot be forged", forged.status >= 400, String(forged.status));
check(
  "18 B's owner cannot write for A, or attach A's customer to B",
  (
    await api(OB, `/salon_customer_notes`, {
      method: "POST",
      body: JSON.stringify({ salon_id: A, customer_id: custA, body: "x" }),
    })
  ).status >= 400 &&
    (
      await api(OB, `/salon_customer_notes`, {
        method: "POST",
        body: JSON.stringify({ salon_id: B, customer_id: custA, body: "x" }),
      })
    ).status >= 400,
);
check(
  "19 the customer cannot write a note",
  (
    await api(C, `/salon_customer_notes`, {
      method: "POST",
      body: JSON.stringify({ salon_id: A, customer_id: custA, body: "x" }),
    })
  ).status >= 400,
);
const moved = await api(RA, `/salon_customer_notes?id=eq.${noteId}`, {
  method: "PATCH",
  body: JSON.stringify({ salon_id: B }),
});
check("20 a note cannot be moved to another salon", moved.status >= 400, String(moved.status));
check(
  "21 B's owner cannot edit or delete A's note",
  (
    await api(OB, `/salon_customer_notes?id=eq.${noteId}`, {
      method: "PATCH",
      body: JSON.stringify({ body: "z" }),
    })
  ).body?.length === 0 &&
    (await api(OB, `/salon_customer_notes?id=eq.${noteId}`, { method: "DELETE" })).body?.length ===
      0,
);
check(
  "22 the author deletes the note",
  (await api(RA, `/salon_customer_notes?id=eq.${noteId}`, { method: "DELETE" })).body?.length === 1,
);
check("23 bookings, items and memberships unchanged by these calls", (await fp()) === before);

// Clean up everything this run created (local test database only; membership guards bypassed).
await q(`set session_replication_role = replica`);
await q(`delete from bookings where code = any($1)`, [codes]);
await q(`delete from salon_customers where phone_key=$1`, [custPhone]);
await q(`delete from salon_members where user_id = any($1)`, [users.map((u) => u.id)]);
await q(`delete from salons where id=$1`, [B]);
await q(`delete from auth.users where id = any($1)`, [users.map((u) => u.id)]);
await q(`set session_replication_role = origin`);
await db.end();
console.log(`SUMMARY ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
