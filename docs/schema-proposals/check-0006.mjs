// Applies drizzle/migrations 0000-0005 and proposal 0006 to an in-memory PostgreSQL (PGlite) and checks
// the access rules, the same-salon triggers and the transactional functions.
// Run from a scratch folder:  npm i @electric-sql/pglite  &&  node <repo>/docs/schema-proposals/check-0006.mjs <repo>
// Not part of the app build; it needs no database, network or secret. Exit code 1 when a check fails.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import fs from "fs";

const repo = process.argv[2] ?? ".";
const db = new PGlite({ extensions: { btree_gist } });

// Minimal stand-ins for what Supabase provides.
await db.exec(`
create schema extensions; create schema auth;
create role anon; create role authenticated; create role service_role;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated;
`);
const dir = `${repo}/drizzle/migrations`;
for (const f of fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  console.log("applied", f);
}
await db.exec(
  fs.readFileSync(`${repo}/docs/schema-proposals/0006_specialist_self_service.sql`, "utf8"),
);
console.log("applied 0006 proposal\n");

// Fixtures: demo salon A (from 0000/0002) and a second salon B with its own manager and specialist.
const A = "a0000000-0000-0000-0000-000000000001";
const B = "a0000000-0000-0000-0000-00000000000b";
const SP1 = "d0000000-0000-0000-0000-000000000001"; // salon A
const SP2 = "d0000000-0000-0000-0000-000000000002"; // salon A
const SPB = "d0000000-0000-0000-0000-00000000000b"; // salon B
const LINE_A = "b0000000-0000-0000-0000-000000000001";
const LINE_A2 = "b0000000-0000-0000-0000-000000000002";
const LINE_B = "b0000000-0000-0000-0000-00000000000b";
const MA = (
  await db.query(
    `select email from salon_members where salon_id = $1 and role = 'manager' limit 1`,
    [A],
  )
).rows[0].email;
const MB = "manager-b@example.com";
const X = "sara@example.com"; // specialist login for SP1
await db.query(
  `insert into salons (id, name, slug, tagline, phone, address, city) values ($1,'B','salon-b','','','','')`,
  [B],
);
await db.query(`insert into lines (id, salon_id, name, sort) values ($1,$2,'B line',1)`, [
  LINE_B,
  B,
]);
await db.query(
  `insert into specialists (id, salon_id, name, title) values ($1,$2,'B specialist','')`,
  [SPB, B],
);
await db.query(`insert into salon_members (salon_id, email, role) values ($1,$2,'manager')`, [
  B,
  MB,
]);
const STATION_B = (
  await db.query(`insert into stations (salon_id, name) values ($1,'B chair') returning id`, [B])
).rows[0].id;
const OFFER1 = (
  await db.query(
    `select id, service_id from specialist_services where specialist_id = $1 limit 1`,
    [SP1],
  )
).rows[0];
const OFFER2 = (
  await db.query(`select id from specialist_services where specialist_id = $1 limit 1`, [SP2])
).rows[0].id;

const superuser = (sql, params = []) => db.query(sql, params);
async function as(email, sql, params = []) {
  await db.exec(
    `reset role; select set_config('request.jwt.claims', '${JSON.stringify({ email })}', false); set role authenticated;`,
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
const count = async (sql, params) => Number((await superuser(sql, params)).rows[0].n);

console.log("1. Manager gives access");
allowed(
  "manager of A grants a login to SP1",
  await as(
    MA,
    `insert into salon_members (salon_id,email,role,specialist_id,can_edit_schedule,can_edit_time_off)
    values ($1,$2,'specialist',$3,true,true) returning id`,
    [A, X, SP1],
  ),
);
refused(
  "a specialist login must be linked to a specialist",
  await as(
    MA,
    `insert into salon_members (salon_id,email,role) values ($1,'y@x.com','specialist') returning id`,
    [A],
  ),
);
refused(
  "manager of A cannot link a login to a specialist of B",
  await as(
    MA,
    `insert into salon_members (salon_id,email,role,specialist_id) values ($1,'z@x.com','specialist',$2) returning id`,
    [A, SPB],
  ),
);

console.log("2. Managers cannot touch other managers or other salons");
refused(
  "manager of A cannot add a manager",
  await as(
    MA,
    `insert into salon_members (salon_id,email,role) values ($1,'evil@x.com','manager') returning id`,
    [A],
  ),
);
refused(
  "manager of A cannot remove the manager of B",
  await as(MA, `delete from salon_members where salon_id=$1 returning id`, [B]),
);
refused(
  "manager of A cannot change members of B",
  await as(MA, `update salon_members set can_edit_schedule=true where salon_id=$1 returning id`, [
    B,
  ]),
);
refused(
  "manager of A cannot remove its own manager row",
  await as(MA, `delete from salon_members where email=$1 returning id`, [MA]),
);
refused(
  "manager of A cannot add a login in salon B",
  await as(
    MA,
    `insert into salon_members (salon_id,email,role,specialist_id) values ($1,'q@x.com','specialist',$2) returning id`,
    [B, SPB],
  ),
);

console.log("3. Specialist without permission cannot change services");
refused(
  "SP1 without 'services' cannot change own price",
  await as(X, `update specialist_services set price=1 where id=$1 returning id`, [OFFER1.id]),
);
refused(
  "SP1 cannot change own permissions",
  await as(X, `update salon_members set can_edit_services=true where email=$1 returning id`, [X]),
);

console.log("4. Permitted specialist edits only own services");
allowed(
  "manager turns on 'services' for SP1",
  await as(MA, `update salon_members set can_edit_services=true where email=$1 returning id`, [X]),
);
const STATION_A = (
  await as(
    MA,
    `insert into stations (salon_id, line_id, name) select $1, line_id, 'A chair' from services where id=$2 returning id`,
    [A, OFFER1.service_id],
  )
).rows[0].id;
const edit = await as(
  X,
  `update specialist_services set duration_min=55, cleanup_min=10, price=777000, station_id=$2 where id=$1
  returning duration_min, cleanup_min, price, station_id`,
  [OFFER1.id, STATION_A],
);
check(
  "SP1 changes duration, rest, price and station of own service",
  edit.ok &&
    edit.n === 1 &&
    edit.rows[0].duration_min === 55 &&
    edit.rows[0].cleanup_min === 10 &&
    edit.rows[0].price === 777000 &&
    edit.rows[0].station_id === STATION_A,
  edit,
);
refused(
  "SP1 cannot move own service to another specialist",
  await as(X, `update specialist_services set specialist_id=$2 where id=$1 returning id`, [
    OFFER1.id,
    SP2,
  ]),
);
refused(
  "value limits still apply (duration 0)",
  await as(X, `update specialist_services set duration_min=0 where id=$1 returning id`, [
    OFFER1.id,
  ]),
);

console.log("5. Specialist cannot change another specialist");
refused(
  "SP1 cannot change SP2's price",
  await as(X, `update specialist_services set price=1 where id=$1 returning id`, [OFFER2]),
);
refused(
  "SP1 cannot add a service for SP2",
  await as(
    X,
    `insert into specialist_services (salon_id,specialist_id,service_id,duration_min,cleanup_min,price) values ($1,$2,$3,30,0,1) returning id`,
    [A, SP2, OFFER1.service_id],
  ),
);
refused(
  "SP1 cannot add hours for SP2",
  await as(
    X,
    `insert into work_hours (salon_id,specialist_id,weekday,start_min,end_min) values ($1,$2,5,600,900) returning id`,
    [A, SP2],
  ),
);
refused(
  "SP1 cannot add time off for SP2",
  await as(
    X,
    `insert into time_off (salon_id,specialist_id,day) values ($1,$2,'2027-01-11') returning id`,
    [A, SP2],
  ),
);
refused(
  "SP1 cannot replace SP2's weekday via function",
  await as(X, `select public.replace_weekday_hours($1,$2,5::smallint,'[]'::jsonb)`, [A, SP2]),
);

console.log("6. Nobody writes hours of a specialist of another salon");
for (const [table, cols, vals] of [
  ["work_hours", "weekday,start_min,end_min", "5,600,900"],
  ["work_days", "day,start_min,end_min", "'2027-01-10',600,900"],
  ["time_off", "day", "'2027-01-10'"],
]) {
  refused(
    `manager of A: ${table} for SPB with salon_id A`,
    await as(
      MA,
      `insert into ${table} (salon_id,specialist_id,${cols}) values ($1,$2,${vals}) returning id`,
      [A, SPB],
    ),
  );
  refused(
    `manager of A: ${table} for SPB with salon_id B`,
    await as(
      MA,
      `insert into ${table} (salon_id,specialist_id,${cols}) values ($1,$2,${vals}) returning id`,
      [B, SPB],
    ),
  );
  refused(
    `SP1: ${table} for SPB`,
    await as(
      X,
      `insert into ${table} (salon_id,specialist_id,${cols}) values ($1,$2,${vals}) returning id`,
      [A, SPB],
    ),
  );
}
refused(
  "manager of A: replace_weekday_hours for SPB",
  await as(
    MA,
    `select public.replace_weekday_hours($1,$2,5::smallint,'[{"start":600,"end":900}]'::jsonb)`,
    [A, SPB],
  ),
);
refused(
  "manager of A: set_day_hours for SPB",
  await as(
    MA,
    `select public.set_day_hours($1,$2,array['2027-01-10']::date[],'[{"start":600,"end":900}]'::jsonb)`,
    [A, SPB],
  ),
);
refused(
  "SP1 cannot move own hours to salon B",
  await as(X, `update work_hours set salon_id=$2 where specialist_id=$1 returning id`, [SP1, B]),
);

console.log("7. A failed save keeps the previous hours");
allowed(
  "SP1 replaces Friday hours",
  await as(
    X,
    `select public.replace_weekday_hours($1,$2,5::smallint,'[{"start":540,"end":780},{"start":900,"end":1200}]'::jsonb) as r`,
    [A, SP1],
  ),
);
const friday = () =>
  superuser(
    `select start_min, end_min from work_hours where specialist_id=$1 and weekday=5 order by start_min`,
    [SP1],
  );
const before = JSON.stringify((await friday()).rows);
refused(
  "overlapping windows are refused",
  await as(
    X,
    `select public.replace_weekday_hours($1,$2,5::smallint,'[{"start":540,"end":800},{"start":780,"end":900}]'::jsonb) as r`,
    [A, SP1],
  ),
);
refused(
  "off-grid windows are refused",
  await as(
    X,
    `select public.replace_weekday_hours($1,$2,5::smallint,'[{"start":541,"end":800}]'::jsonb) as r`,
    [A, SP1],
  ),
);
check(
  "Friday hours are unchanged after the failed saves",
  JSON.stringify((await friday()).rows) === before,
  (await friday()).rows,
);
await superuser(`update salon_members set can_edit_schedule=false where email=$1`, [X]);
refused(
  "without 'schedule' the function refuses",
  await as(X, `select public.replace_weekday_hours($1,$2,5::smallint,'[]'::jsonb) as r`, [A, SP1]),
);
check(
  "Friday hours are unchanged after the refused save",
  JSON.stringify((await friday()).rows) === before,
  (await friday()).rows,
);
await superuser(`update salon_members set can_edit_schedule=true where email=$1`, [X]);

console.log("8. Hours of a date replace only that date");
allowed(
  "SP1 sets hours for two dates",
  await as(
    X,
    `select public.set_day_hours($1,$2,array['2027-01-10','2027-01-12']::date[],'[{"start":600,"end":720}]'::jsonb) as r`,
    [A, SP1],
  ),
);
check(
  "two date rows exist",
  (await count(`select count(*) n from work_days where specialist_id=$1`, [SP1])) === 2,
  null,
);
const daysBefore = (
  await superuser(`select day, start_min from work_days where specialist_id=$1 order by day`, [SP1])
).rows;
refused(
  "an invalid replacement for those dates is refused",
  await as(
    X,
    `select public.set_day_hours($1,$2,array['2027-01-10']::date[],'[{"start":700,"end":600}]'::jsonb) as r`,
    [A, SP1],
  ),
);
check(
  "date hours are unchanged after the failed save",
  JSON.stringify(
    (
      await superuser(`select day, start_min from work_days where specialist_id=$1 order by day`, [
        SP1,
      ])
    ).rows,
  ) === JSON.stringify(daysBefore),
  null,
);
allowed(
  "SP1 sends one date back to the weekly hours",
  await as(X, `select public.set_day_hours($1,$2,array['2027-01-10']::date[],'[]'::jsonb) as r`, [
    A,
    SP1,
  ]),
);
check(
  "only the other date keeps its own hours",
  (await count(`select count(*) n from work_days where specialist_id=$1 and day='2027-01-12'`, [
    SP1,
  ])) === 1 &&
    (await count(`select count(*) n from work_days where specialist_id=$1`, [SP1])) === 1,
  null,
);
check(
  "weekly hours were not touched by date changes",
  JSON.stringify((await friday()).rows) === before,
  null,
);
refused(
  "overlapping rows for one date are refused by the table",
  await as(
    X,
    `insert into work_days (salon_id,specialist_id,day,start_min,end_min) values ($1,$2,'2027-01-12',700,800) returning id`,
    [A, SP1],
  ),
);

console.log("9. Time off reaches availability");
allowed(
  "SP1 records time off",
  await as(
    X,
    `insert into time_off (salon_id,specialist_id,day,start_min,end_min,reason) values ($1,$2,'2027-01-13',600,720,'doctor') returning id`,
    [A, SP1],
  ),
);
await db.exec("set role anon");
const busy = await db.query(
  `select * from public.get_busy_intervals($1,'2027-01-13','2027-01-13')`,
  [A],
);
await db.exec("reset role");
check(
  "get_busy_intervals (used by the booking engine) returns it to the public booking",
  busy.rows.some((b) => b.specialist_id === SP1 && b.start_min === 600 && b.end_min === 720),
  busy.rows,
);
await db.exec("set role anon");
let anonRead;
try {
  anonRead = { ok: true, n: (await db.query("select * from time_off")).rows.length };
} catch (e) {
  anonRead = { ok: false, err: e.message };
}
await db.exec("reset role");
refused("the public cannot read time-off reasons", anonRead);

console.log("10. Defining a service is all or nothing");
const totals = async () =>
  [
    await count(`select count(*) n from lines`),
    await count(`select count(*) n from services`),
    await count(`select count(*) n from specialist_services`),
  ].join("/");
const t0 = await totals();
refused(
  "SP1 without 'define' cannot define a service",
  await as(
    X,
    `select public.define_specialist_service($1,$2,null,'New line','Cut','hair',30,0,100,null) as id`,
    [A, SP1],
  ),
);
await superuser(`update salon_members set can_define_services=true where email=$1`, [X]);
refused(
  "invalid zone (fails at the service step)",
  await as(
    X,
    `select public.define_specialist_service($1,$2,null,'New line','Cut','elbow',30,0,100,null) as id`,
    [A, SP1],
  ),
);
refused(
  "invalid duration (fails at the last step)",
  await as(
    X,
    `select public.define_specialist_service($1,$2,null,'New line','Cut','hair',0,0,100,null) as id`,
    [A, SP1],
  ),
);
refused(
  "station of salon B (fails at the last step)",
  await as(
    X,
    `select public.define_specialist_service($1,$2,null,'New line','Cut','hair',30,0,100,$3) as id`,
    [A, SP1, STATION_B],
  ),
);
refused(
  "define for SP2 is refused for SP1",
  await as(
    X,
    `select public.define_specialist_service($1,$2,$3,null,'Cut','hair',30,0,100,null) as id`,
    [A, SP2, LINE_A],
  ),
);
refused(
  "manager of A cannot define for SPB",
  await as(
    MA,
    `select public.define_specialist_service($1,$2,null,'L','Cut','hair',30,0,100,null) as id`,
    [A, SPB],
  ),
);
check("no line, service or link was left behind", (await totals()) === t0, {
  before: t0,
  after: await totals(),
});
const defined = await as(
  X,
  `select public.define_specialist_service($1,$2,null,'New line','Fade','hair',40,5,250000,null) as id`,
  [A, SP1],
);
check(
  "a valid definition creates line, service and link together",
  defined.ok &&
    (await totals()) !== t0 &&
    (await count(
      `select count(*) n from specialist_services where service_id=$1 and specialist_id=$2`,
      [defined.rows?.[0]?.id, SP1],
    )) === 1,
  defined,
);

console.log("11. Stations stay inside their salon and line");
refused(
  "SP1 cannot link a station of salon B",
  await as(X, `update specialist_services set station_id=$2 where id=$1 returning id`, [
    OFFER1.id,
    STATION_B,
  ]),
);
refused(
  "manager of A cannot link a station of salon B",
  await as(MA, `update specialist_services set station_id=$2 where id=$1 returning id`, [
    OFFER2,
    STATION_B,
  ]),
);
refused(
  "a station cannot use a line of another salon",
  await as(MA, `insert into stations (salon_id,line_id,name) values ($1,$2,'x') returning id`, [
    A,
    LINE_B,
  ]),
);
refused(
  "manager of A cannot add a station to salon B",
  await as(MA, `insert into stations (salon_id,name) values ($1,'x') returning id`, [B]),
);
refused(
  "manager of A cannot rename a station of salon B",
  await as(MA, `update stations set name='mine' where id=$1 returning id`, [STATION_B]),
);
const otherLine = (
  await as(
    MA,
    `insert into stations (salon_id,line_id,name) values ($1,$2,'nail desk') returning id`,
    [A, LINE_A2],
  )
).rows[0].id;
refused(
  "a station of another line cannot serve this service",
  await as(X, `update specialist_services set station_id=$2 where id=$1 returning id`, [
    OFFER1.id,
    otherLine,
  ]),
);
refused(
  "a station in use cannot be moved to another line",
  await as(MA, `update stations set line_id=$2 where id=$1 returning id`, [STATION_A, LINE_A2]),
);

console.log("12. Revoking access works");
allowed(
  "manager removes SP1's login",
  await as(MA, `delete from salon_members where email=$1 returning id`, [X]),
);
refused(
  "removed login can no longer add hours",
  await as(
    X,
    `insert into work_hours (salon_id,specialist_id,weekday,start_min,end_min) values ($1,$2,4,600,900) returning id`,
    [A, SP1],
  ),
);

console.log("13. A specialist reads their own login row, and only that");
const Y = "yas@example.com"; // specialist login for SP2, salon A
const Z = "zed@example.com"; // specialist login for SPB, salon B
await superuser(
  `insert into salon_members (salon_id,email,role,specialist_id,can_edit_schedule) values ($1,$2,'specialist',$3,true)`,
  [A, X, SP1],
);
await superuser(
  `insert into salon_members (salon_id,email,role,specialist_id) values ($1,$2,'specialist',$3)`,
  [A, Y, SP2],
);
await superuser(
  `insert into salon_members (salon_id,email,role,specialist_id) values ($1,$2,'specialist',$3)`,
  [B, Z, SPB],
);
async function ownRowChecks(label) {
  // The exact reads listMySalons and salonAccess make (staff.server.ts).
  const home = await as(
    X,
    `select m.role, m.specialist_id, s.slug from salon_members m join salons s on s.id = m.salon_id where m.email = $1`,
    [X],
  );
  check(
    `${label}: listMySalons read returns salon A with role specialist for SP1`,
    home.ok &&
      home.n === 1 &&
      home.rows[0].role === "specialist" &&
      home.rows[0].specialist_id === SP1,
    home,
  );
  const work = await as(
    X,
    `select specialist_id, can_edit_services, can_define_services, can_edit_schedule, can_edit_time_off
       from salon_members where salon_id = $1 and role = 'specialist' and email = $2`,
    [A, X],
  );
  check(
    `${label}: salonAccess read finds SP1 with its permissions`,
    work.ok &&
      work.n === 1 &&
      work.rows[0].specialist_id === SP1 &&
      work.rows[0].can_edit_schedule === true,
    work,
  );
  const all = await as(X, `select email from salon_members`);
  check(
    `${label}: a specialist sees no row but their own`,
    all.ok && all.rows.length === 1 && all.rows[0].email === X,
    all,
  );
  refused(
    `${label}: cannot read another specialist of the same salon`,
    await as(X, `select id from salon_members where email = $1`, [Y]),
  );
  refused(
    `${label}: cannot read the salon's manager row`,
    await as(X, `select id from salon_members where email = $1`, [MA]),
  );
  refused(
    `${label}: cannot read salon B's members`,
    await as(X, `select id from salon_members where salon_id = $1`, [B]),
  );
  const mgr = await as(MA, `select email from salon_members where salon_id = $1`, [A]);
  check(
    `${label}: manager of A still reads all of A's members`,
    mgr.ok && mgr.rows.length === 3,
    mgr,
  );
  refused(
    `${label}: manager of A cannot read salon B's members`,
    await as(MA, `select id from salon_members where salon_id = $1`, [B]),
  );
  await db.exec(`set role anon`);
  let anonRows;
  try {
    anonRows = { ok: true, n: (await db.query(`select id from salon_members`)).rows.length };
  } catch (e) {
    anonRows = { ok: false, err: e.message };
  } finally {
    await db.exec(`reset role`);
  }
  refused(`${label}: anon reads no member`, anonRows);
}
await ownRowChecks("with 0002 policy");
// Without 0002's own-membership policy, 0006's own policy alone must still let the specialist in.
await superuser(`drop policy "Members can read their own memberships" on salon_members`);
await ownRowChecks("0006 policy alone");
await superuser(
  `create policy "Members can read their own memberships" on salon_members for select to authenticated
     using (email = lower((select auth.jwt()) ->> 'email'))`,
);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
