// Numbering: named after chain proposal 0012; on the main migration path (PR #9) it is 0014_*.sql.
// Applies drizzle/migrations 0000-0012 to PostgreSQL and checks the registration field management of
// 0012: admin-only functions (role refusals, no direct writes), the reason rule inside every function,
// locked settings, key / kind / source immutability, the audit log, the 60-active-field limit (also on
// re-activation and for service_role writes), kind checks and phone normalisation of stored values
// (src/test/fixtures/phone-cases.json), the 0008 review reset, salon_public_details, tenant isolation,
// and that changing the field rules never changes a salon (draft, pending, approved, suspended ...).
// Default: in-memory PGlite (single connection, so the concurrency checks are skipped).
// With --pg: a real PostgreSQL server (embedded-postgres, temporary data folder) and extra
// connections for concurrent creates / activations at 59 active fields, reorders and updates.
// Plain PostgreSQL with auth stand-ins; NOT real Supabase (Auth, PostgREST and Storage not involved).
// Run from a scratch folder:  npm i @electric-sql/pglite embedded-postgres pg
//                             node check-0012.mjs <repo> [--pg]
// Exit code 1 when a check fails.
import fs from "fs";
import os from "os";
import path from "path";

const args = process.argv.slice(2);
const real = args.includes("--pg");
const repo = args.find((a) => !a.startsWith("--")) ?? ".";
let db;
let server = null;
let connect = null;
if (real) {
  // The PostgreSQL binaries of the embedded-postgres package in the scratch folder (or PG_BIN),
  // with a fresh data folder under the system temp folder.
  const { execFileSync } = await import("child_process");
  const { default: pg } = await import("pg");
  const bin =
    process.env.PG_BIN ??
    path.join(
      "node_modules",
      "@embedded-postgres",
      `${process.platform}-${process.arch}`,
      "native",
      "bin",
    );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "check-0012-"));
  const data = path.join(tmp, "data");
  const port = 54330;
  execFileSync(
    `${bin}/initdb`,
    ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--no-locale"],
    {
      stdio: "ignore",
    },
  );
  execFileSync(
    `${bin}/pg_ctl`,
    [
      "-D",
      data,
      "-o",
      `-p ${port} -k ${tmp} -c listen_addresses=127.0.0.1`,
      "-w",
      "-l",
      `${tmp}/log`,
      "start",
    ],
    { stdio: "ignore" },
  );
  server = {
    stop: async () =>
      execFileSync(`${bin}/pg_ctl`, ["-D", data, "-m", "fast", "-w", "stop"], { stdio: "ignore" }),
  };
  connect = async () => {
    const c = new pg.Client({ host: "127.0.0.1", port, user: "postgres", database: "postgres" });
    await c.connect();
    return c;
  };
  const main = await connect();
  db = {
    exec: (sql) => main.query(sql),
    query: async (sql, params = []) => {
      const r = await main.query(sql, params);
      return { rows: r.rows, affectedRows: r.rowCount ?? 0 };
    },
    close: () => main.end(),
  };
  console.log("PostgreSQL", (await db.query("show server_version")).rows[0].server_version);
} else {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  db.close = async () => {};
}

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

const u = (n, email) => ({ id: `e0000000-0000-0000-0000-${String(n).padStart(12, "0")}`, email });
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
    return { ok: false, err: e.message, code: e.code, hint: e.hint };
  } finally {
    await db.exec("reset role");
  }
}
let failures = 0;
function check(name, pass, detail) {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${pass ? "" : `  ${JSON.stringify(detail)}`}`);
}
const allowed = (name, r) => check(name, r.ok, r);
const refused = (name, r, code, hint) =>
  check(name, !r.ok && (!code || r.code === code) && (!hint || r.hint === hint), r);
const one = async (who, sql, params) => (await as(who, sql, params)).rows?.[0];
const val = async (sql, params) => (await superuser(sql, params)).rows[0]?.v;

// --- State before 0012 (0000-0011): salons in every status, a manager in the draft salon, extra
// values (opening hours, logo) and an accepted review.
for (const f of files.filter((f) => f < "0014")) await apply(f);
const A = "a0000000-0000-0000-0000-000000000001"; // seed salon (approved, legacy manager)
const SVC = "c0000000-0000-0000-0000-000000000001";
const SP = "d0000000-0000-0000-0000-000000000001";
const MA_EMAIL = (await superuser(`select email from salon_members where salon_id=$1`, [A])).rows[0]
  .email;
const MA = u(1, MA_EMAIL);
const ADM = u(2, "admin@example.com");
const ADM2 = u(3, "admin2@example.com");
const O = [1, 2, 3, 4, 5, 6, 7].map((i) => u(10 + i, `owner${i}@example.com`));
const X = u(20, "stranger@example.com");
const MGR = u(21, "manager-d@example.com");
for (const x of [MA, ADM, ADM2, ...O, X, MGR])
  await superuser(`insert into auth.users values ($1,$2)`, [x.id, x.email]);
for (const x of [ADM, ADM2])
  await superuser(`insert into platform_admins (user_id, note) values ($1,'sql editor')`, [x.id]);
await as(MA, `select public.claim_my_memberships()`);

const reg = async (o, name) =>
  (
    await one(
      o,
      `select salon_id from public.register_salon($1,'تهران','مالک سالن','09121234567')`,
      [name],
    )
  ).salon_id;
const submit = (o, s) => as(o, `select public.submit_salon_for_review($1) v`, [s]);
const review = (s, action, note = "دلیل بررسی") =>
  as(ADM, `select public.review_salon($1,$2,$3) v`, [s, action, note]);
const acceptMobile = (s) =>
  as(
    ADM,
    `select public.admin_update_salon($1,'{}'::jsonb,'{"owner_mobile":"accepted"}'::jsonb,'بررسی شد')`,
    [s],
  );
const save = (o, s, fields, values) =>
  as(o, `select public.save_salon_registration($1,$2::jsonb,$3::jsonb)`, [
    s,
    JSON.stringify(fields ?? {}),
    JSON.stringify(values ?? {}),
  ]);
const statusOf = (s) => val(`select status v from salons where id=$1`, [s]);

const [O1, O2, O3, O4, O5, O6, O7] = O;
const D = await reg(O1, "سالن پیش‌نویس");
const inv = (await one(O1, `select public.invite_member($1,$2,'manager') id`, [D, MGR.email])).id;
await as(MGR, `select public.respond_to_invitation($1,true)`, [inv]);
await save(O1, D, {}, { opening_hours: { value: "شنبه تا چهارشنبه" } });
const NC = await reg(O2, "سالن تکمیل");
await submit(O2, NC);
await review(NC, "request_completion");
const RJ = await reg(O3, "سالن ردشده");
await submit(O3, RJ);
await review(RJ, "reject");
const P = await reg(O4, "سالن در انتظار");
await submit(O4, P);
const P2 = await reg(O5, "سالن در انتظار ۲");
await submit(O5, P2);
const AP = await reg(O6, "سالن تأییدشده");
await save(
  O6,
  AP,
  {},
  {
    opening_hours: { value: "هر روز ۹ تا ۲۰" },
    logo: { value: "", files: [`${AP}/logo.png`] },
  },
);
await submit(O6, AP);
await acceptMobile(AP);
await review(AP, "approve");
const SU = await reg(O7, "سالن تعلیق");
await submit(O7, SU);
await acceptMobile(SU);
await review(SU, "approve");
await review(SU, "suspend");
const expectStatus = {
  [D]: "draft",
  [NC]: "needs_completion",
  [RJ]: "rejected",
  [P]: "pending_review",
  [P2]: "pending_review",
  [AP]: "approved",
  [SU]: "suspended",
  [A]: "approved",
};
let setupOk = true;
for (const [s, st] of Object.entries(expectStatus)) if ((await statusOf(s)) !== st) setupOk = false;

const fieldRows = (cols = "to_jsonb(f) - 'updated_at' - 'updated_by'") =>
  val(`select json_agg(${cols} order by key)::text v from salon_registration_fields f`);
const snap = async () =>
  (
    await superuser(
      `select (select json_agg(to_jsonb(s) order by id)::text from salons s) salons,
              (select json_agg(json_build_object('id', id, 'public', public.salon_is_public(id)) order by id)::text
                 from salons) public,
              (select count(*)::int from salon_status_history) history,
              (select json_agg(to_jsonb(v) order by salon_id, field_key)::text from salon_registration_values v) vals,
              (select json_agg(to_jsonb(r) order by salon_id, field_key)::text from salon_field_reviews r) reviews`,
    )
  ).rows[0];
const fieldsBefore = await fieldRows();
const pre = await snap();

await apply(files.find((f) => f.startsWith("0014")));
console.log("");

console.log("1. Existing data is kept");
check("setup: salons in draft, needs_completion, rejected, pending, approved, suspended", setupOk);
check("the 13 seed fields are unchanged", (await fieldRows()) === fieldsBefore);
check(
  "salons, public visibility, status history, values and reviews are unchanged",
  JSON.stringify(await snap()) === JSON.stringify(pre),
);
check(
  "updated_at is set on every field, updated_by empty",
  (await val(
    `select count(*)::int v from salon_registration_fields where updated_at is not null and updated_by is null`,
  )) === 13,
);

const keysInOrder = async () =>
  (await superuser(`select array_agg(key order by sort, key) k from salon_registration_fields`))
    .rows[0].k;
const create = (who, key, kind = "text", opts = {}) =>
  as(who, `select public.admin_create_registration_field($1,$2,$3,$4,$5,$6,$7,$8,$9) v`, [
    key,
    opts.label ?? `فیلد ${key}`,
    kind,
    opts.stage ?? "profile",
    "submit" in opts ? opts.submit : false,
    opts.activate ?? false,
    opts.review ?? false,
    opts.private ?? ["file", "image", "images"].includes(kind),
    "reason" in opts ? opts.reason : "ایجاد فیلد",
  ]);
const update = (who, key, changes, reason = "تغییر تنظیم") =>
  as(who, `select public.admin_update_registration_field($1,$2::jsonb,$3)`, [
    key,
    JSON.stringify(changes),
    reason,
  ]);
const reorder = (who, keys, reason = "ترتیب جدید") =>
  as(who, `select public.admin_reorder_registration_fields($1::text[],$2)`, [keys, reason]);
const audits = () => val(`select count(*)::int v from admin_audit_log`);

console.log("2. Only platform admins can use the field functions");
const order0 = await keysInOrder();
const rev0 = [...order0].reverse();
for (const [name, who] of [
  ["anon", null],
  ["owner", O1],
  ["manager", MGR],
  ["legacy manager", MA],
  ["stranger", X],
]) {
  refused(
    `${name}: list fields`,
    await as(who, `select * from public.admin_registration_fields()`),
    "42501",
  );
  refused(`${name}: create`, await create(who, "by_" + name.replace(" ", "_")), "42501");
  refused(`${name}: update`, await update(who, "opening_hours", { label: "ساعات" }), "42501");
  refused(`${name}: reorder`, await reorder(who, rev0), "42501");
}
const list = await as(ADM, `select * from public.admin_registration_fields()`);
check("admin lists all 13 fields in order", list.ok && list.rows.length === 13, list);
const nameRow = list.rows?.find((r) => r.key === "name");
check(
  "the list says which settings are locked",
  JSON.stringify(nameRow?.locked) ===
    JSON.stringify(["is_active", "required_to_submit", "is_private"]) &&
    JSON.stringify(list.rows.find((r) => r.key === "logo")?.locked) ===
      JSON.stringify(["is_private"]) &&
    JSON.stringify(list.rows.find((r) => r.key === "opening_hours")?.locked) === "[]",
  list.rows?.map((r) => [r.key, r.locked]),
);
const oh = list.rows?.find((r) => r.key === "opening_hours");
check(
  "value_count and missing_by_status count the salons",
  oh?.value_count === 2 &&
    oh?.missing_by_status?.approved === 1 &&
    oh?.missing_by_status?.pending_review === 2 &&
    oh?.missing_by_status?.draft === undefined,
  oh,
);

console.log("3. No direct writes to the field table or the audit log");
for (const [name, who] of [
  ["admin", ADM],
  ["owner", O1],
]) {
  refused(
    `${name}: insert a field`,
    await as(
      who,
      `insert into salon_registration_fields (key,label,kind,source,stage,required_to_submit,required_to_activate,needs_admin_review,is_private,sort)
       values ('direct','مستقیم','text','value','profile',false,false,false,false,500)`,
    ),
    "42501",
  );
  refused(
    `${name}: update a field`,
    await as(who, `update salon_registration_fields set label='تغییر' where key='opening_hours'`),
    "42501",
  );
  refused(
    `${name}: delete a field`,
    await as(who, `delete from salon_registration_fields where key='opening_hours'`),
    "42501",
  );
  refused(
    `${name}: write the audit log`,
    await as(
      who,
      `insert into admin_audit_log (actor_user_id, action, detail) values ($1,'field.create','{}')`,
      [who.id],
    ),
    "42501",
  );
}
check("fields unchanged after the refused writes", (await fieldRows()) === fieldsBefore);

console.log("4. A reason of 3..500 characters is checked inside every function");
const audit0 = await audits();
for (const [label, reason] of [
  ["null", null],
  ["empty", ""],
  ["spaces only", "   "],
  ["2 characters", "ab"],
  ["2 characters inside spaces", "  اب  "],
  ["2 characters inside NBSP", "\u00a0ab\u00a0"],
  ["501 characters", "x".repeat(501)],
]) {
  refused(`create, reason ${label}`, await create(ADM, "r_test", "text", { reason }), "22023");
  refused(
    `update, reason ${label}`,
    await update(ADM, "opening_hours", { label: "ساعات کاری" }, reason),
    "22023",
  );
  refused(`reorder, reason ${label}`, await reorder(ADM, rev0, reason), "22023");
}
check(
  "no field and no audit row written by the refused calls",
  (await fieldRows()) === fieldsBefore && (await audits()) === audit0,
);
allowed(
  "a 3-character reason is accepted (create)",
  await create(ADM, "instagram", "text", { reason: "abc" }),
);
allowed(
  "a 500-character reason is accepted (update)",
  await update(ADM, "instagram", { label: "اینستاگرام" }, "y".repeat(500)),
);
allowed(
  "a reason with surrounding spaces is accepted (reorder)",
  await reorder(ADM, [...(await keysInOrder())].reverse(), "  ترتیب  "),
);
const lastReasons = (
  await superuser(
    `select detail->>'reason' r from admin_audit_log where action like 'field.%' order by created_at`,
  )
).rows.map((r) => r.r);
check(
  "the audit log keeps the trimmed reasons",
  lastReasons.length === 3 &&
    lastReasons[0] === "abc" &&
    lastReasons[1].length === 500 &&
    lastReasons[2] === "ترتیب",
  lastReasons,
);

console.log("5. Creating fields");
const ig = (await superuser(`select * from salon_registration_fields where key='instagram'`))
  .rows[0];
check(
  "a new field is an extra value, active, placed last, updated_by = the admin",
  ig?.source === "value" && ig.is_active && ig.updated_by === ADM.id,
  ig,
);
const createAudit = (
  await superuser(
    `select * from admin_audit_log where action='field.create' and detail->>'key'='instagram'`,
  )
).rows[0];
check(
  "field.create is audited with the actor and the new row",
  createAudit?.actor_user_id === ADM.id &&
    createAudit.detail.after.kind === "text" &&
    createAudit.detail.after.sort === 140 &&
    createAudit.salon_id === null,
  createAudit,
);
refused("the same key twice", await create(ADM, "instagram"), "23505");
for (const key of ["Instagram", "1abc", "a", "a-b", "ab c", "x".repeat(42), "", null])
  refused(`bad key ${JSON.stringify(key)}`, await create(ADM, key), "22023");
refused("label of 1 character", await create(ADM, "lbl1", "text", { label: "  ا  " }), "22023");
refused(
  "label of 81 characters",
  await create(ADM, "lbl2", "text", { label: "ب".repeat(81) }),
  "22023",
);
refused("unknown kind", await create(ADM, "kind1", "number"), "22023");
refused("unknown stage", await create(ADM, "stage1", "text", { stage: "other" }), "22023");
refused("a missing flag", await create(ADM, "flag1", "text", { submit: null }), "22023");
for (const kind of ["file", "image", "images"])
  refused(
    `a public ${kind} field`,
    await create(ADM, `pub_${kind}`, kind, { private: false }),
    "23514",
    "locked",
  );
allowed("label is trimmed", await create(ADM, "whatsapp", "phone", { label: "  واتس‌اپ  " }));
check(
  "stored label is trimmed",
  (await val(`select label v from salon_registration_fields where key='whatsapp'`)) === "واتس‌اپ",
);
for (const [key, kind, opts] of [
  ["contact_email", "email", {}],
  ["private_note", "text", { private: true }],
  ["about_long", "long_text", {}],
  ["work_hours", "hours", {}],
  ["id_card", "file", {}],
  ["gallery", "images", {}],
])
  allowed(`create ${kind} field ${key}`, await create(ADM, key, kind, opts));

console.log("6. Updating fields: changes, refusals and locked settings");
const audit1 = await audits();
allowed(
  "label and stage change",
  await update(ADM, "instagram", { label: "صفحه اینستاگرام", stage: "signup" }),
);
const upd = (
  await superuser(
    `select detail from admin_audit_log where action='field.update' order by created_at desc limit 1`,
  )
).rows[0]?.detail;
check(
  "field.update keeps only the changed settings, before and after",
  JSON.stringify(Object.keys(upd?.before ?? {}).sort()) === '["label","stage"]' &&
    upd.before.stage === "profile" &&
    upd.after.stage === "signup" &&
    upd.after.label === "صفحه اینستاگرام",
  upd,
);
refused("nothing to change ({})", await update(ADM, "instagram", {}), "22023");
refused(
  "nothing to change (same values)",
  await update(ADM, "instagram", { label: "صفحه اینستاگرام", stage: "signup" }),
  "22023",
);
refused("unknown setting", await update(ADM, "instagram", { sort: 5 }), "22023");
refused("kind is not a setting", await update(ADM, "instagram", { kind: "phone" }), "22023");
refused("key is not a setting", await update(ADM, "instagram", { key: "insta" }), "22023");
refused("source is not a setting", await update(ADM, "instagram", { source: "salon" }), "22023");
refused(
  "a flag must be true or false",
  await update(ADM, "instagram", { is_active: "no" }),
  "22023",
);
refused("a label must be text", await update(ADM, "instagram", { label: 12 }), "22023");
refused("label too short", await update(ADM, "instagram", { label: " ب " }), "22023");
refused("bad stage", await update(ADM, "instagram", { stage: "x" }), "22023");
refused("no such field", await update(ADM, "nope", { label: "هیچ" }), "P0002");
for (const [key, changes] of [
  ["name", { is_active: false }],
  ["name", { required_to_submit: false }],
  ["owner_name", { is_private: false }],
  ["owner_mobile", { is_private: false }],
  ["city", { is_private: true }],
  ["logo", { is_private: false }],
  ["id_card", { is_private: false }],
  ["gallery", { is_private: false }],
])
  refused(
    `${key}: ${Object.keys(changes)[0]} is locked`,
    await update(ADM, key, changes),
    "23514",
    "locked",
  );
check("refused updates wrote no audit row", (await audits()) === audit1 + 1);
allowed(
  "name: label and required_to_activate can change",
  await update(ADM, "name", { label: "نام کامل سالن", required_to_activate: true }),
);
allowed(
  "put name back",
  await update(ADM, "name", { label: "نام سالن", required_to_activate: false }),
);
const t0 = await val(
  `select updated_at::text v from salon_registration_fields where key='whatsapp'`,
);
allowed("second admin changes a field", await update(ADM2, "whatsapp", { stage: "signup" }));
const w = (
  await superuser(
    `select updated_at::text t, updated_by from salon_registration_fields where key='whatsapp'`,
  )
).rows[0];
check("updated_at and updated_by follow the change", w.t !== t0 && w.updated_by === ADM2.id, w);
for (const [label, sql] of [
  ["key", `update salon_registration_fields set key='insta' where key='instagram'`],
  ["kind", `update salon_registration_fields set kind='phone' where key='instagram'`],
  ["source", `update salon_registration_fields set source='salon' where key='instagram'`],
]) {
  const r = await superuser(sql).then(
    () => ({ ok: true }),
    (e) => ({ ok: false, code: e.code, hint: e.hint }),
  );
  refused(`even the database owner cannot change ${label}`, r, "23514", "locked");
}
for (const [label, sql] of [
  ["switch name off", `update salon_registration_fields set is_active=false where key='name'`],
  ["make a file public", `update salon_registration_fields set is_private=false where key='logo'`],
  [
    "make an owner field public",
    `update salon_registration_fields set is_private=false where key='owner_name'`,
  ],
  [
    "make a salon column private",
    `update salon_registration_fields set is_private=true where key='city'`,
  ],
  ["label of 1 character", `update salon_registration_fields set label='x' where key='instagram'`],
]) {
  const r = await superuser(sql).then(
    () => ({ ok: true }),
    (e) => ({ ok: false, code: e.code }),
  );
  refused(`table rule (database owner): ${label}`, r, "23514");
}

console.log("7. Reordering");
const cur = await keysInOrder();
const moved = [cur[1], cur[0], ...cur.slice(2)];
allowed("a full permutation", await reorder(ADM, moved));
const sorts = (await superuser(`select key, sort from salon_registration_fields order by sort`))
  .rows;
check(
  "sort becomes 10, 20, 30 ... in the new order",
  sorts.every((r, i) => r.key === moved[i] && r.sort === (i + 1) * 10),
  sorts,
);
const ro = (
  await superuser(
    `select detail from admin_audit_log where action='field.reorder' order by created_at desc limit 1`,
  )
).rows[0]?.detail;
check(
  "field.reorder is audited with both orders",
  JSON.stringify(ro?.after) === JSON.stringify(moved) &&
    JSON.stringify(ro?.before) === JSON.stringify(cur),
  ro,
);
refused("the same order", await reorder(ADM, moved), "22023");
refused("a key missing", await reorder(ADM, moved.slice(1)), "22023");
refused("a key twice", await reorder(ADM, [moved[0], ...moved.slice(0, -1)]), "22023");
refused("an unknown key", await reorder(ADM, [...moved.slice(0, -1), "nope"]), "22023");
refused("a null key", await reorder(ADM, [...moved.slice(0, -1), null]), "22023");
refused("an extra key", await reorder(ADM, [...moved, "nope"]), "22023");
allowed("put the order back", await reorder(ADM, cur));

console.log("8. Phone normalisation (shared fixture) and kind checks of stored values");
const phoneCases = JSON.parse(
  fs.readFileSync(`${repo}/src/test/fixtures/phone-cases.json`, "utf8"),
);
const storedValue = (s, k) =>
  val(`select value v from salon_registration_values where salon_id=$1 and field_key=$2`, [s, k]);
for (const c of phoneCases) {
  const n = await one(
    O1,
    `select public.normalize_phone($1) n, public.registration_value_problem('phone', public.normalize_phone($1), '{}') p`,
    [c.input],
  );
  check(
    `normalize_phone ${JSON.stringify(c.input)} -> ${JSON.stringify(c.normalized)} (${c.valid ? "valid" : "invalid"})`,
    n?.n === c.normalized && (n.p === null) === c.valid && (c.valid || n.p === "bad_phone"),
    n,
  );
  const before = await storedValue(D, "whatsapp");
  const r = await save(O1, D, {}, { whatsapp: { value: c.input } });
  if (c.valid)
    check(
      `stored phone value for ${JSON.stringify(c.input)} is ${JSON.stringify(c.normalized)}`,
      r.ok && (await storedValue(D, "whatsapp")) === c.normalized,
      r,
    );
  else
    check(
      `phone value ${JSON.stringify(c.input)} refused (bad_phone), stored value unchanged`,
      !r.ok &&
        r.code === "22023" &&
        r.hint === "bad_phone" &&
        (await storedValue(D, "whatsapp")) === before,
      r,
    );
  const beforeCol = await val(`select phone v from salons where id=$1`, [D]);
  const rc = await save(O1, D, { phone: c.input }, {});
  const col = await val(`select phone v from salons where id=$1`, [D]);
  if (c.valid)
    check(
      `salon phone column for ${JSON.stringify(c.input)} is ${JSON.stringify(c.normalized)}`,
      rc.ok && col === c.normalized,
      rc,
    );
  else
    check(
      `salon phone column refuses ${JSON.stringify(c.input)}`,
      !rc.ok && rc.code === "22023" && col === beforeCol,
      rc,
    );
}
const valueCase = async (name, values, ok, hint) => {
  const r = await save(O1, D, {}, values);
  check(name, ok ? r.ok : !r.ok && r.code === "22023" && (!hint || r.hint === hint), r);
};
await valueCase("text of 200 characters", { instagram: { value: "ا".repeat(200) } }, true);
await valueCase(
  "text of 201 characters",
  { instagram: { value: "ا".repeat(201) } },
  false,
  "too_long",
);
await valueCase("long text of 2000 characters", { about_long: { value: "ب".repeat(2000) } }, true);
await valueCase(
  "long text of 2001 characters",
  { about_long: { value: "ب".repeat(2001) } },
  false,
  "too_long",
);
await valueCase(
  "hours of 301 characters",
  { work_hours: { value: "۱".repeat(301) } },
  false,
  "too_long",
);
await valueCase(
  "email with surrounding spaces",
  { contact_email: { value: "  Salon.Info@Example.ir\u00a0" } },
  true,
);
check("email stored trimmed", (await storedValue(D, "contact_email")) === "Salon.Info@Example.ir");
for (const bad of ["salon@example", "a b@example.ir", "سالن@example.ir", `${"a".repeat(116)}@x.ir`])
  await valueCase(
    `email ${JSON.stringify(bad.slice(0, 20))} refused`,
    { contact_email: { value: bad } },
    false,
    "bad_email",
  );
await valueCase(
  "files on a text field",
  { instagram: { value: "x", files: [`${D}/a.png`] } },
  false,
  "files_not_allowed",
);
await valueCase(
  "text on an image field",
  { logo: { value: "x", files: [] } },
  false,
  "value_not_allowed",
);
await valueCase(
  "two files on an image field",
  { logo: { value: "", files: [`${D}/a.png`, `${D}/b.png`] } },
  false,
  "too_many_files",
);
await valueCase(
  "ten images",
  { gallery: { value: "", files: Array.from({ length: 10 }, (_, i) => `${D}/g${i}.png`) } },
  true,
);
await valueCase(
  "eleven images",
  { gallery: { value: "", files: Array.from({ length: 11 }, (_, i) => `${D}/g${i}.png`) } },
  false,
  "too_many_files",
);
await valueCase(
  "a file outside the salon folder",
  { id_card: { value: "", files: [`${AP}/id.pdf`] } },
  false,
);
await valueCase("a salon column as an extra value", { city: { value: "تهران" } }, false);
await valueCase("an unknown key", { nope: { value: "x" } }, false);

console.log("9. The 0008 review reset still works");
allowed("whatsapp needs review", await update(ADM, "whatsapp", { needs_admin_review: true }));
await save(
  O1,
  D,
  {},
  {
    whatsapp: { value: "09123456789" },
    business_license: { value: "", files: [`${D}/lic.pdf`] },
  },
);
const reviewOf = (s, k) =>
  val(`select state v from salon_field_reviews where salon_id=$1 and field_key=$2`, [s, k]);
await as(
  ADM,
  `select public.admin_update_salon($1,'{}'::jsonb,'{"whatsapp":"accepted","business_license":"accepted"}'::jsonb,'بررسی شد')`,
  [D],
);
await save(
  O1,
  D,
  {},
  {
    whatsapp: { value: "۰۹۱۲ ۳۴۵ ۶۷۸۹" },
    business_license: { value: "", files: [`${D}/lic.pdf`] },
  },
);
check(
  "the same number in Persian digits keeps the review",
  (await reviewOf(D, "whatsapp")) === "accepted",
);
check(
  "the same file list keeps the review",
  (await reviewOf(D, "business_license")) === "accepted",
);
await save(
  O1,
  D,
  {},
  { whatsapp: { value: "09120000000" }, business_license: { value: "", files: [`${D}/lic2.pdf`] } },
);
check("a different number loses the review", (await reviewOf(D, "whatsapp")) === undefined);
check("a different file loses the review", (await reviewOf(D, "business_license")) === undefined);
allowed(
  "whatsapp no longer needs review",
  await update(ADM, "whatsapp", { needs_admin_review: false }),
);

console.log("10. Public details of a salon");
await superuser(
  `insert into salon_registration_values (salon_id, field_key, value) values
   ($1,'instagram','salon_ap'), ($1,'private_note','یادداشت خصوصی'), ($1,'contact_email','  ')`,
  [AP],
);
const details = async (who, s) =>
  (await one(who, `select public.salon_public_details($1) d`, [s]))?.d;
const apd = await details(null, AP);
const pubOrder = (await keysInOrder()).filter((k) => ["opening_hours", "instagram"].includes(k));
check(
  "anon sees the approved salon's public, non-file values in field order",
  JSON.stringify(apd?.map((x) => x.key)) === JSON.stringify(pubOrder) &&
    apd.find((x) => x.key === "opening_hours")?.value === "هر روز ۹ تا ۲۰",
  apd,
);
check(
  "private values, files and blank values are not shown",
  !JSON.stringify(apd).includes("یادداشت") && !JSON.stringify(apd).includes("logo"),
);
check("draft salon: nothing", JSON.stringify(await details(null, D)) === "[]");
check("pending salon: nothing", JSON.stringify(await details(O4, P)) === "[]");
check("suspended salon: nothing", JSON.stringify(await details(null, SU)) === "[]");

console.log("10b. Public details and admin review: only accepted values of reviewed fields (anon)");
// One field per review state, all public text fields of the approved salon AP with a value.
const RV = {
  rv_free: "بدون-نیاز-به-بررسی",
  rv_new: "بررسی-نشده",
  rv_pending: "برگشته-به-انتظار",
  rv_rejected: "ردشده-توسط-مدیر",
  rv_accepted: "پذیرفته-شده",
  rv_elsewhere: "پذیرفته-در-سالن-دیگر",
  rv_changed: "مقدار-قدیمی-پذیرفته",
};
for (const key of Object.keys(RV))
  allowed(
    `create public field ${key}`,
    await create(ADM, key, "text", { review: key !== "rv_free" }),
  );
for (const [key, value] of Object.entries(RV))
  await superuser(
    `insert into salon_registration_values (salon_id, field_key, value) values ($1,$2,$3)`,
    [AP, key, value],
  );
await superuser(
  `insert into salon_registration_values (salon_id, field_key, value) values ($1,'rv_elsewhere','x')`,
  [D],
);
const reviewSalon = (s, reviews) =>
  as(ADM, `select public.admin_update_salon($1,'{}'::jsonb,$2::jsonb,'بررسی مدارک')`, [
    s,
    JSON.stringify(reviews),
  ]);
allowed(
  "admin accepts rv_pending, rv_accepted, rv_changed; rejects rv_rejected",
  await reviewSalon(AP, {
    rv_pending: "accepted",
    rv_accepted: "accepted",
    rv_changed: "accepted",
    rv_rejected: "rejected",
  }),
);
allowed("admin sends rv_pending back to pending", await reviewSalon(AP, { rv_pending: "pending" }));
allowed(
  "rv_elsewhere is accepted only in another salon",
  await reviewSalon(D, { rv_elsewhere: "accepted" }),
);
allowed(
  "rv_changed gets a new value after acceptance",
  await superuser(
    `select public.apply_registration_values($1,'{"rv_changed":{"value":"مقدار-جدید"}}'::jsonb)`,
    [AP],
  ).then(
    () => ({ ok: true }),
    (e) => ({ ok: false, err: e.message }),
  ),
);
const reviewState = async (k) =>
  (await val(`select state v from salon_field_reviews where salon_id=$1 and field_key=$2`, [
    AP,
    k,
  ])) ?? "none";
check(
  "review rows of AP: free none, new none, pending none, rejected rejected, accepted accepted, elsewhere none, changed none",
  JSON.stringify(await Promise.all(Object.keys(RV).map(reviewState))) ===
    JSON.stringify(["none", "none", "none", "rejected", "accepted", "none", "none"]),
  await Promise.all(Object.keys(RV).map(reviewState)),
);
const bad = await superuser(
  `insert into salon_field_reviews (salon_id, field_key, state) values ($1,'rv_new','pending')`,
  [AP],
).then(
  () => ({ ok: true }),
  (e) => ({ ok: false, code: e.code }),
);
refused("a 'pending' review row cannot exist (pending = no row)", bad, "23514");
for (const [who, name] of [
  [null, "anon"],
  [X, "signed-in stranger"],
]) {
  const r = await as(who, `select public.salon_public_details($1) d`, [AP]);
  const got = r.rows?.[0]?.d ?? [];
  const keys = got.map((x) => x.key).filter((k) => k.startsWith("rv_"));
  const text = JSON.stringify(got);
  check(`${name}: the call works`, r.ok, r);
  check(
    `${name}: field without review need is shown`,
    keys.includes("rv_free") && text.includes(RV.rv_free),
    got,
  );
  check(
    `${name}: never-reviewed value hidden`,
    !keys.includes("rv_new") && !text.includes(RV.rv_new),
  );
  check(
    `${name}: pending (review cleared) value hidden`,
    !keys.includes("rv_pending") && !text.includes(RV.rv_pending),
  );
  check(
    `${name}: rejected value hidden`,
    !keys.includes("rv_rejected") && !text.includes(RV.rv_rejected),
  );
  check(
    `${name}: accepted value shown`,
    keys.includes("rv_accepted") && text.includes(RV.rv_accepted),
    got,
  );
  check(
    `${name}: acceptance in another salon does not count`,
    !keys.includes("rv_elsewhere") && !text.includes(RV.rv_elsewhere),
  );
  check(
    `${name}: a value changed after acceptance is hidden (old and new)`,
    !keys.includes("rv_changed") && !text.includes(RV.rv_changed) && !text.includes("مقدار-جدید"),
  );
  check(
    `${name}: exactly rv_free and rv_accepted are public`,
    JSON.stringify(keys.sort()) === '["rv_accepted","rv_free"]',
    keys,
  );
}
allowed("rv_free now needs review", await update(ADM, "rv_free", { needs_admin_review: true }));
check(
  "anon: turning on review hides the existing value until accepted",
  !JSON.stringify(await details(null, AP)).includes(RV.rv_free),
);
allowed("admin accepts rv_free", await reviewSalon(AP, { rv_free: "accepted" }));
check("anon: shown once accepted", JSON.stringify(await details(null, AP)).includes(RV.rv_free));
allowed(
  "rv_new no longer needs review",
  await update(ADM, "rv_new", { needs_admin_review: false }),
);
check(
  "anon: a field without review need is shown as before",
  JSON.stringify(await details(null, AP)).includes(RV.rv_new),
);
allowed("rv_rejected switched off", await update(ADM, "rv_rejected", { is_active: false }));
const anonAll = JSON.stringify(await details(null, AP));
check(
  "anon: no unaccepted value of a reviewed field is returned",
  ![RV.rv_pending, RV.rv_rejected, RV.rv_elsewhere, RV.rv_changed, "مقدار-جدید"].some((v) =>
    anonAll.includes(v),
  ),
  anonAll,
);
check(
  "anon cannot read values or reviews directly",
  (await val(
    `select has_table_privilege('anon','public.salon_registration_values','SELECT') v`,
  )) === false &&
    (await val(`select has_table_privilege('anon','public.salon_field_reviews','SELECT') v`)) ===
      false,
);
check(
  "anon: the draft salon's accepted rv_elsewhere is not public",
  JSON.stringify(await details(null, D)) === "[]",
);

console.log("11. Tenant isolation");
refused(
  "an owner cannot save another salon's values",
  await save(O1, AP, {}, { instagram: { value: "x" } }),
  "42501",
);
refused(
  "an owner cannot save a pending salon of another owner",
  await save(O1, P, {}, { instagram: { value: "x" } }),
  "42501",
);
check(
  "missing fields of another salon: nothing",
  (await one(O1, `select public.salon_missing_fields($1,'activate') v`, [AP]))?.v === null,
);
check(
  "an owner reads no values of another salon",
  (await as(O1, `select * from salon_registration_values where salon_id=$1`, [AP])).rows.length ===
    0,
);
check(
  "a stranger reads no values",
  (await as(X, `select * from salon_registration_values`)).rows.length === 0,
);
check(
  "a stranger reads no audit rows",
  (await as(X, `select * from admin_audit_log`)).rows.length === 0,
);
check(
  "an owner reads no audit rows",
  (await as(O1, `select * from admin_audit_log`)).rows.length === 0,
);
allowed(
  "the manager of the draft salon can save its values",
  await save(MGR, D, {}, { instagram: { value: "salon_d" } }),
);
check(
  "signed-in users still read the field rules",
  (await as(X, `select key from salon_registration_fields`)).rows.length > 13,
);

console.log(
  "12. Changing the rules never changes a salon; they count at the next submit / approve",
);
await acceptMobile(P);
await acceptMobile(P2);
const s1 = await snap();
const salonsOnly = (x) => JSON.stringify([x.salons, x.public, x.history]);
allowed(
  "instagram becomes required to submit and to activate",
  await update(ADM, "instagram", { required_to_submit: true, required_to_activate: true }),
);
allowed(
  "a new field required to activate",
  await create(ADM, "tax_id", "text", { activate: true }),
);
allowed(
  "opening_hours needs review",
  await update(ADM, "opening_hours", { needs_admin_review: true }),
);
allowed("logo switched off (salons have logos)", await update(ADM, "logo", { is_active: false }));
const s2 = await snap();
check("no salon row, visibility or status history changed", salonsOnly(s2) === salonsOnly(s1));
check("no value or review changed", s2.vals === s1.vals && s2.reviews === s1.reviews);
check(
  "approved salon stays approved and public",
  (await statusOf(AP)) === "approved" &&
    (await val(`select public.salon_is_public($1) v`, [AP])) === true,
);
check(
  "anon still reads the approved salon",
  (await as(null, `select id from salons where id=$1`, [AP])).rows.length === 1,
);
check(
  "anon still reads the seed salon's services",
  (await as(null, `select id from services where salon_id=$1`, [A])).rows.length > 0,
);
const apMissing = (await one(ADM, `select public.salon_missing_fields($1,'activate') v`, [AP]))?.v;
check(
  "the admin sees what the approved salon lacks (information only)",
  Array.isArray(apMissing) &&
    apMissing.includes("tax_id") &&
    apMissing.includes("opening_hours:not_reviewed"),
  apMissing,
);
const DAY = await val(`select (public.salon_local_now()::date + 2)::text v`);
const booking = await superuser(
  `select public.create_booking($1,$2::date,'مهمان','09120000000',$3::jsonb) c`,
  [
    A,
    DAY,
    JSON.stringify([
      {
        service_id: SVC,
        specialist_id: SP,
        start_min: 1230,
        end_min: 1275,
        busy_end_min: 1285,
        price: 350000,
      },
    ]),
  ],
).then(
  (r) => ({ ok: true, rows: r.rows }),
  (e) => ({ ok: false, err: e.message }),
);
check("a guest booking at the approved seed salon still works", booking.ok, booking);
check(
  "suspending the approved salon works",
  (await review(AP, "suspend")).rows?.[0]?.v === "suspended",
);
check(
  "reinstating it works although fields are missing",
  (await review(AP, "reinstate")).rows?.[0]?.v === "approved",
);
check(
  "the suspended salon can be reinstated",
  (await review(SU, "reinstate")).rows?.[0]?.v === "approved",
);
const h0 = s2.history;
const blocked = await review(P, "approve");
check(
  "pending salon: approval names the new required fields",
  !blocked.ok &&
    blocked.code === "23514" &&
    blocked.err.includes("instagram") &&
    blocked.err.includes("tax_id"),
  blocked,
);
check(
  "pending salon stays pending, no history row",
  (await statusOf(P)) === "pending_review" &&
    (await val(`select count(*)::int v from salon_status_history`)) === h0 + 3,
);
check(
  "other decisions on a pending salon still work",
  (await review(P2, "request_completion")).rows?.[0]?.v === "needs_completion",
);
const sub = async (o, s) => (await submit(o, s)).rows?.[0]?.v;
check(
  "draft salon with the value: submit works",
  JSON.stringify(await sub(O1, D)) === "[]" && (await statusOf(D)) === "pending_review",
);
check(
  "needs_completion salon without it: submit lists instagram",
  JSON.stringify(await sub(O2, NC)) === '["instagram"]' &&
    (await statusOf(NC)) === "needs_completion",
);
check(
  "rejected salon without it: submit lists instagram",
  JSON.stringify(await sub(O3, RJ)) === '["instagram"]' && (await statusOf(RJ)) === "rejected",
);
const igValues = await val(
  `select count(*)::int v from salon_registration_values where field_key='instagram'`,
);
const reviewsNow = await val(`select count(*)::int v from salon_field_reviews`);
allowed("instagram switched off", await update(ADM, "instagram", { is_active: false }));
check(
  "switching off keeps the values and reviews",
  (await val(
    `select count(*)::int v from salon_registration_values where field_key='instagram'`,
  )) === igValues && (await val(`select count(*)::int v from salon_field_reviews`)) === reviewsNow,
);
check(
  "needs_completion salon: submit works once the field is off",
  JSON.stringify(await sub(O2, NC)) === "[]",
);
const stillBlocked = await review(P, "approve");
check(
  "pending salon: still blocked by tax_id only",
  !stillBlocked.ok &&
    stillBlocked.err.includes("tax_id") &&
    !stillBlocked.err.includes("instagram"),
  stillBlocked,
);
allowed("tax_id no longer required", await update(ADM, "tax_id", { required_to_activate: false }));
check(
  "pending salon: approval works now",
  (await review(P, "approve")).rows?.[0]?.v === "approved",
);
check(
  "hidden values of a switched-off field are not public",
  !JSON.stringify(await details(null, AP)).includes("salon_ap"),
);
allowed("logo switched back on", await update(ADM, "logo", { is_active: true }));
check(
  "the logo files are still there",
  JSON.stringify(
    await val(
      `select file_paths v from salon_registration_values where salon_id=$1 and field_key='logo'`,
      [AP],
    ),
  ) === JSON.stringify([`${AP}/logo.png`]),
);
const s3 = await snap();
const untouched = (x, id) => JSON.parse(x.salons).find((s) => s.id === id);
check(
  "salons nobody acted on are byte-for-byte unchanged (seed salon, rejected salon)",
  JSON.stringify(untouched(s3, A)) === JSON.stringify(untouched(s1, A)) &&
    JSON.stringify(untouched(s3, RJ)) === JSON.stringify(untouched(s1, RJ)),
);
const fieldAudits = (
  await superuser(`select actor_user_id, detail from admin_audit_log where action like 'field.%'`)
).rows;
check(
  "every field.* audit row has an admin actor and a reason of 3+ characters",
  fieldAudits.length > 10 &&
    fieldAudits.every(
      (r) => [ADM.id, ADM2.id].includes(r.actor_user_id) && [...r.detail.reason].length >= 3,
    ),
);

console.log("13. At most 60 active fields, also when a field is switched back on");
const activeCount = () =>
  val(`select count(*)::int v from salon_registration_fields where is_active`);
let filler = 0;
while ((await activeCount()) < 60) {
  const r = await create(ADM, `fill_${++filler}`);
  if (!r.ok) {
    check("filler create", false, r);
    break;
  }
}
check("60 active fields", (await activeCount()) === 60);
refused("a 61st field", await create(ADM, "too_many"), "23514", "limit");
refused(
  "switching a field back on at 60",
  await update(ADM, "instagram", { is_active: true }),
  "23514",
  "limit",
);
check(
  "instagram stays off",
  (await val(`select is_active v from salon_registration_fields where key='instagram'`)) === false,
);
// As on Supabase, service_role bypasses RLS (the stand-in role is created without it).
await superuser(`alter role service_role bypassrls`);
const asRole = (role, sql) =>
  db.exec(`set role ${role}; ${sql}; reset role;`).then(
    () => ({ ok: true }),
    async (e) => {
      await db.exec("reset role");
      return { ok: false, code: e.code, hint: e.hint };
    },
  );
refused(
  "service_role insert at 60",
  await asRole(
    "service_role",
    `insert into salon_registration_fields (key,label,kind,source,stage,required_to_submit,required_to_activate,needs_admin_review,is_private,sort) values ('svc_x','سرویس','text','value','profile',false,false,false,false,900)`,
  ),
  "23514",
  "limit",
);
refused(
  "service_role re-activation at 60",
  await asRole(
    "service_role",
    `update salon_registration_fields set is_active=true where key='instagram'`,
  ),
  "23514",
  "limit",
);
refused(
  "database owner insert at 60",
  await superuser(
    `insert into salon_registration_fields (key,label,kind,source,stage,required_to_submit,required_to_activate,needs_admin_review,is_private,sort) values ('own_x','مالک','text','value','profile',false,false,false,false,900)`,
  ).then(
    () => ({ ok: true }),
    (e) => ({ ok: false, code: e.code, hint: e.hint }),
  ),
  "23514",
  "limit",
);
allowed(
  "an inactive field can still be added at 60 (database owner)",
  await superuser(
    `insert into salon_registration_fields (key,label,kind,source,stage,required_to_submit,required_to_activate,needs_admin_review,is_private,sort,is_active) values ('off_x','خاموش','text','value','profile',false,false,false,false,900,false)`,
  ).then(
    () => ({ ok: true }),
    (e) => ({ ok: false, err: e.message }),
  ),
);
allowed("other changes still work at 60", await update(ADM, "fill_1", { label: "پرکننده" }));
allowed("switch one filler off", await update(ADM, `fill_${filler}`, { is_active: false }));
allowed(
  "now instagram can be switched back on",
  await update(ADM, "instagram", { is_active: true }),
);
check("60 active again", (await activeCount()) === 60);
allowed(
  "switch instagram off again (59 active)",
  await update(ADM, "instagram", { is_active: false }),
);
const adminList = await as(ADM, `select * from public.admin_registration_fields()`);
check(
  "the admin list has every field, active or not",
  adminList.ok &&
    adminList.rows.length === (await val(`select count(*)::int v from salon_registration_fields`)),
);

console.log("14. Privileges and function settings");
const fnSig = [
  "public.admin_registration_fields()",
  "public.admin_create_registration_field(text,text,text,text,boolean,boolean,boolean,boolean,text)",
  "public.admin_update_registration_field(text,jsonb,text)",
  "public.admin_reorder_registration_fields(text[],text)",
];
for (const fn of fnSig) {
  const p = (
    await superuser(
      `select prosecdef d, proconfig c, has_function_privilege('anon',$1,'execute') anon, has_function_privilege('authenticated',$1,'execute') auth from pg_proc where oid=$1::regprocedure`,
      [fn],
    )
  ).rows[0];
  check(
    `${fn}: SECURITY DEFINER, fixed search_path, not for anon`,
    p.d && JSON.stringify(p.c) === '["search_path=public"]' && !p.anon && p.auth,
    p,
  );
}
for (const fn of [
  "public.apply_registration_values(uuid,jsonb)",
  "public.apply_salon_fields(uuid,jsonb)",
  "public.salon_public_details(uuid)",
]) {
  const p = (
    await superuser(`select prosecdef d, proconfig c from pg_proc where oid=$1::regprocedure`, [fn])
  ).rows[0];
  check(
    `${fn}: SECURITY DEFINER with fixed search_path`,
    p.d && JSON.stringify(p.c) === '["search_path=public"]',
    p,
  );
}
check(
  "anon may read public details",
  (await val(
    `select has_function_privilege('anon','public.salon_public_details(uuid)','execute') v`,
  )) === true,
);
for (const fn of [
  "public.registration_fields_guard()",
  "public.registration_fields_active_limit()",
])
  check(
    `${fn} cannot be called by signed-in users`,
    (await val(`select has_function_privilege('authenticated',$1,'execute') v`, [fn])) === false,
  );
for (const priv of ["INSERT", "UPDATE", "DELETE"]) {
  check(
    `authenticated has no ${priv} on the field table`,
    (await val(
      `select has_table_privilege('authenticated','public.salon_registration_fields',$1) v`,
      [priv],
    )) === false,
  );
  check(
    `authenticated has no ${priv} on the audit log`,
    (await val(`select has_table_privilege('authenticated','public.admin_audit_log',$1) v`, [
      priv,
    ])) === false,
  );
}
check(
  "anon cannot read the field table",
  (await val(
    `select has_table_privilege('anon','public.salon_registration_fields','SELECT') v`,
  )) === false,
);

if (real) {
  console.log("15. Concurrency (real PostgreSQL, separate connections)");
  const claims = (who) => JSON.stringify({ sub: who.id, email: who.email });
  const session = async (who) => {
    const c = await connect();
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claims',$1,true)`, [claims(who)]);
    await c.query("set local role authenticated");
    return c;
  };
  const settle = (p) =>
    p.then(
      () => ({ ok: true }),
      (e) => ({ ok: false, code: e.code, hint: e.hint, err: e.message }),
    );
  const createSql = `select public.admin_create_registration_field($1,'فیلد هم‌زمان','text','profile',false,false,false,false,'هم‌زمانی')`;
  const updateSql = `select public.admin_update_registration_field($1,$2::jsonb,'هم‌زمانی')`;
  const tx = async (who, sql, params) => {
    const c = await session(who);
    try {
      await c.query(sql, params);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback").catch(() => {});
      throw e;
    } finally {
      await c.end();
    }
  };
  const pending = async (p, ms = 400) => {
    let done = false;
    p.finally(() => (done = true)).catch(() => {});
    await new Promise((r) => setTimeout(r, ms));
    return !done;
  };
  check("start: 59 active fields", (await activeCount()) === 59);

  // a. A create holds the limit lock; an activation started meanwhile waits and then sees 60.
  const c1 = await session(ADM);
  await c1.query(createSql, ["cc_one"]);
  const c2 = await session(ADM);
  const act = settle(c2.query(updateSql, ["instagram", '{"is_active":true}']));
  check("the activation waits for the open create", await pending(act));
  await c1.query("commit");
  const actR = await act;
  check(
    "after the create commits, the activation is refused (limit)",
    !actR.ok && actR.code === "23514" && actR.hint === "limit",
    actR,
  );
  await c2.query("rollback");
  await c1.end();
  await c2.end();
  check(
    "exactly 60 active, instagram still off",
    (await activeCount()) === 60 &&
      (await val(`select is_active v from salon_registration_fields where key='instagram'`)) ===
        false,
  );
  await tx(ADM, updateSql, ["cc_one", '{"is_active":false}']);

  // b. Two creates at 59: exactly one wins.
  const both = await Promise.all([
    settle(tx(ADM, createSql, ["cc_two"])),
    settle(tx(ADM2, createSql, ["cc_three"])),
  ]);
  check(
    "two creates at 59: exactly one succeeds",
    both.filter((r) => r.ok).length === 1 &&
      both.filter((r) => !r.ok && r.hint === "limit").length === 1,
    both,
  );
  check("60 active", (await activeCount()) === 60);
  const winner = both[0].ok ? "cc_two" : "cc_three";
  await tx(ADM, updateSql, [winner, '{"is_active":false}']);

  // c. Two activations at 59: exactly one wins.
  const acts = await Promise.all([
    settle(tx(ADM, updateSql, ["instagram", '{"is_active":true}'])),
    settle(tx(ADM2, updateSql, ["cc_one", '{"is_active":true}'])),
  ]);
  check(
    "two activations at 59: exactly one succeeds",
    acts.filter((r) => r.ok).length === 1 &&
      acts.filter((r) => !r.ok && r.hint === "limit").length === 1,
    acts,
  );
  check("60 active", (await activeCount()) === 60);
  // d. A create and an activation at once (60 active): both refused, no deadlock.
  const full = await Promise.all([
    settle(tx(ADM, createSql, ["cc_four"])),
    settle(tx(ADM2, updateSql, [acts[0].ok ? "cc_one" : "instagram", '{"is_active":true}'])),
  ]);
  check(
    "at 60: concurrent create and activation are both refused",
    full.every((r) => !r.ok && r.hint === "limit"),
    full,
  );
  await tx(ADM, updateSql, [acts[0].ok ? "instagram" : "cc_one", '{"is_active":false}']);

  // e. Two reorders and two updates of one field at the same time: all finish, no deadlock.
  const k = await keysInOrder();
  const orderA = [...k].reverse();
  const orderB = [k[1], k[0], ...k.slice(2)];
  const reorderSql = `select public.admin_reorder_registration_fields($1::text[],'هم‌زمانی')`;
  const mix = await Promise.all([
    settle(tx(ADM, reorderSql, [orderA])),
    settle(tx(ADM2, reorderSql, [orderB])),
    settle(tx(ADM, updateSql, ["work_hours", '{"label":"ساعات کار هم‌زمان"}'])),
    settle(tx(ADM2, updateSql, ["work_hours", '{"required_to_activate":true}'])),
  ]);
  check(
    "two reorders and two updates at once: all succeed, no deadlock (40P01)",
    mix.every((r) => r.ok),
    mix,
  );
  const fin = await keysInOrder();
  const finSorts = (
    await superuser(`select array_agg(sort order by sort) s from salon_registration_fields`)
  ).rows[0].s;
  check(
    "the final order is one of the two orders, sorts unique",
    (JSON.stringify(fin) === JSON.stringify(orderA) ||
      JSON.stringify(fin) === JSON.stringify(orderB)) &&
      new Set(finSorts).size === finSorts.length,
    fin,
  );
  const wh = (
    await superuser(
      `select label, required_to_activate from salon_registration_fields where key='work_hours'`,
    )
  ).rows[0];
  check(
    "two updates of one field: both changes kept",
    wh.label === "ساعات کار هم‌زمان" && wh.required_to_activate === true,
    wh,
  );

  // f. A create and a reorder at once (59 active): no deadlock. The create succeeds; the reorder
  // succeeds when it runs first, and is refused as stale (22023) when the new key is already there.
  const k2 = await keysInOrder();
  const mix2 = await Promise.all([
    settle(tx(ADM, createSql, ["cc_five"])),
    settle(tx(ADM2, reorderSql, [[...k2].reverse()])),
  ]);
  check(
    "create and reorder at once: create succeeds, reorder succeeds or is refused as stale, no deadlock",
    mix2[0].ok &&
      (mix2[1].ok || mix2[1].code === "22023") &&
      mix2.every((r) => r.ok || r.code !== "40P01"),
    mix2,
  );
  check("still at most 60 active", (await activeCount()) <= 60);
  const expectedAudits = 6 + mix.length + 1 + (mix2[1].ok ? 1 : 0);
  check(
    "each successful concurrent change is audited once, refused ones not at all",
    (await val(
      `select count(*)::int v from admin_audit_log where detail->>'reason'='هم‌زمانی'`,
    )) === expectedAudits,
    expectedAudits,
  );
} else {
  console.log("15. Concurrency: skipped (PGlite has one connection; run with --pg)");
}

await db.close();
if (server) await server.stop();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
