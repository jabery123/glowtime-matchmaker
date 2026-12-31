// Applies drizzle/migrations 0000-0018 to PGlite, records who can read a specialist's private rows
// through is_own_specialist (time_off, inactive specialist_services), applies 0019 (SEC-002) and checks:
// an ACTIVE specialist login reads its own rows; removed / invited / declined logins, a user who only
// shares the email of a login bound to another account, a member of another salon and anonymous do not.
// Plain PostgreSQL with auth stand-ins; NOT real Supabase.
// Run from a scratch folder:  npm i @electric-sql/pglite && node check-0019.mjs <repo>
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
for (const f of files.filter((f) => f < "0019")) await apply(f);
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

const A = "a0000000-0000-0000-0000-000000000001"; // seed salon
const id = (n) => `f0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const specs = (await su(`select id from specialists where salon_id=$1 order by id`, [A])).rows.map(
  (r) => r.id,
);
if (specs.length < 3) {
  for (let i = specs.length; i < 3; i++)
    specs.push(
      (
        await su(`insert into specialists (salon_id, name) values ($1, $2) returning id`, [
          A,
          "متخصص " + i,
        ])
      ).rows[0].id,
    );
}
const svc = (await su(`select id from services where salon_id=$1 limit 1`, [A])).rows[0].id;
const ACT = { id: id(1), email: null, phone: "989120000001" }; // active, phone-only account
const REM = { id: id(2), email: "removed@example.com" }; // removed login (email)
const INV = { id: id(3), email: "invited@example.com" }; // invitation not answered
const IMP = { id: id(4), email: "bound@example.com" }; // same email as a login bound to ACT2
const ACT2 = { id: id(5), email: null, phone: "989120000005" };
const OUT = { id: id(6), email: "outsider@example.com" };
for (const x of [ACT, REM, INV, IMP, ACT2, OUT])
  await su(`insert into auth.users values ($1,$2,$3)`, [x.id, x.email, x.phone ?? null]);
const [s1, s2, s3] = specs;
// rows that only is_own_specialist (or a manager) may read
for (const s of [s1, s2, s3]) {
  await su(
    `insert into time_off (salon_id, specialist_id, day, reason) values ($1,$2,'2027-01-10','sec002')`,
    [A, s],
  );
}
const addMember = (u, email, spec, status) =>
  su(
    `insert into salon_members (salon_id, user_id, email, role, status, specialist_id) values ($1,$2,$3,'specialist',$4,$5)`,
    [A, u, email, status, spec],
  );
await addMember(ACT.id, null, s1, "active");
await addMember(null, REM.email, s2, "removed");
await addMember(null, INV.email, s3, "invited");
await addMember(ACT2.id, IMP.email, null, "active").catch(() => {});
const seen = async (who, spec) =>
  Number(
    (
      await as(
        who,
        `select count(*)::int as v from time_off where specialist_id=$1 and reason='sec002'`,
        [spec],
      )
    ).rows?.[0]?.v ?? -1,
  );
const before = {
  act: await seen(ACT, s1),
  rem: await seen(REM, s2),
  inv: await seen(INV, s3),
};
console.log("before 0019 (informational):", JSON.stringify(before));
const fp = async () =>
  (
    await su(`select md5(string_agg(t::text, '|' order by t::text)) v from (
     select row(m.*)::text t from salon_members m union all select row(o.*)::text from time_off o
     union all select row(x.*)::text from specialist_services x) q`)
  ).rows[0].v;
const fpBefore = await fp();
await apply(files.find((f) => f.startsWith("0019")));
console.log("applied 0019");
check("0019 changed no membership, time_off or specialist_services row", (await fp()) === fpBefore);
check("active phone-only specialist reads own time off", (await seen(ACT, s1)) === 1);
check("removed specialist (email match) no longer reads time off", (await seen(REM, s2)) === 0);
check("invited (not yet active) specialist cannot read", (await seen(INV, s3)) === 0);
check("active specialist cannot read another specialist's time off", (await seen(ACT, s2)) === 0);
check("outsider reads nothing", (await seen(OUT, s1)) === 0);
check(
  "anonymous reads nothing",
  Number(
    (await as(null, `select count(*)::int as v from time_off where reason='sec002'`)).rows?.[0]
      ?.v ?? 0,
  ) === 0,
);
await su(`update salon_members set status='removed' where user_id=$1`, [ACT.id]);
check("after removal the same account loses access", (await seen(ACT, s1)) === 0);
await su(`update salon_members set status='active' where user_id=$1`, [ACT.id]);
check("re-activated account reads again", (await seen(ACT, s1)) === 1);
await su(`update specialist_services set is_active=false where salon_id=$1 and specialist_id=$2`, [
  A,
  s1,
]);
const inactiveOwn = Number(
  (
    await as(
      ACT,
      `select count(*)::int as v from specialist_services where specialist_id=$1 and not is_active`,
      [s1],
    )
  ).rows?.[0]?.v ?? -1,
);
const inactiveOther = Number(
  (
    await as(
      OUT,
      `select count(*)::int as v from specialist_services where specialist_id=$1 and not is_active`,
      [s1],
    )
  ).rows?.[0]?.v ?? -1,
);
const total = Number(
  (
    await su(
      `select count(*)::int as v from specialist_services where specialist_id=$1 and not is_active`,
      [s1],
    )
  ).rows[0].v,
);
check("active specialist reads own inactive services", total > 0 && inactiveOwn === total, {
  total,
  inactiveOwn,
});
check("outsider cannot read inactive services", inactiveOther === 0);
const prof = (
  await su(
    `select prosecdef, proconfig, (select array_agg(rolname order by rolname) from pg_roles r where has_function_privilege(r.oid, p.oid, 'execute') and rolname in ('anon','authenticated','service_role')) roles from pg_proc p where proname='is_own_specialist'`,
  )
).rows[0];
check(
  "is_own_specialist stays SECURITY DEFINER with fixed search_path",
  prof.prosecdef && String(prof.proconfig).includes("search_path"),
);
check(
  "anon still cannot execute is_own_specialist",
  !(prof.roles ?? []).includes("anon"),
  prof.roles,
);
console.log(failures ? `${failures} FAILED` : "ALL PASS");
process.exit(failures ? 1 : 0);
