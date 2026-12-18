// Applies drizzle/migrations 0000-0011 to an in-memory PostgreSQL (PGlite) and checks the membership
// lifecycle: invitations (specialist, receptionist, manager), accept / decline, another account trying
// to accept, duplicates, cancel, role and permission changes, removal and leaving, the last-owner
// guard, cross-salon denial, the history table, and that access existing before 0011 keeps working.
// Plain PostgreSQL with auth stand-ins; NOT real Supabase (Auth, PostgREST and Storage not involved).
// Run from a scratch folder:  npm i @electric-sql/pglite  &&  node check-0011.mjs <repo>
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
create table storage.buckets (id text primary key, name text, public boolean default false);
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

// --- State before 0011 (0000-0010): legacy manager of salon A, an active specialist login, and a
// salon B registered by its owner with an accepted manager.
for (const f of files.filter((f) => f < "0011")) await apply(f);
const A = "a0000000-0000-0000-0000-000000000001";
const SP1 = "d0000000-0000-0000-0000-000000000001";
const SP2 = "d0000000-0000-0000-0000-000000000002";
const SP3 = "d0000000-0000-0000-0000-000000000003";
const MA_EMAIL = (await superuser(`select email from salon_members where salon_id=$1`, [A])).rows[0]
  .email;
const MA = u(1, MA_EMAIL); // legacy manager of A (no owner in A)
const S1 = u(2, "spec1@example.com"); // specialist login of A, active since 0006
const OB = u(3, "owner-b@example.com");
const MB = u(4, "manager-b@example.com");
const SB = u(5, "spec-b@example.com");
const RB = u(6, "reception-b@example.com");
const X = u(7, "stranger@example.com");
const OB2 = u(8, "owner2-b@example.com");
const ADM = u(9, "admin@example.com");
const GONE = u(10, "gone@example.com");
for (const x of [MA, S1, OB, MB, SB, RB, X, OB2, ADM, GONE])
  await superuser(`insert into auth.users values ($1,$2)`, [x.id, x.email]);
await superuser(`insert into platform_admins (user_id, note) values ($1,'sql editor')`, [ADM.id]);
await superuser(
  `insert into salon_members (salon_id,email,role,specialist_id,status,user_id,can_edit_schedule)
   values ($1,$2,'specialist',$3,'active',$4,true)`,
  [A, S1.email, SP1, S1.id],
);
await as(MA, `select public.claim_my_memberships()`);
const B = (
  await one(
    OB,
    `select salon_id from public.register_salon('سالن ب','تبریز','مالک ب','09120000000')`,
  )
).salon_id;
const SPB = (
  await superuser(
    `insert into specialists (salon_id,name,title) values ($1,'متخصص ب','مو') returning id`,
    [B],
  )
).rows[0].id;
const SPB2 = (
  await superuser(
    `insert into specialists (salon_id,name,title) values ($1,'متخصص ب۲','ناخن') returning id`,
    [B],
  )
).rows[0].id;
const mbInvite = (await one(OB, `select public.invite_member($1,$2,'manager') id`, [B, MB.email]))
  .id;
await as(MB, `select public.respond_to_invitation($1,true)`, [mbInvite]);
const before = {
  maManagesA: (await one(MA, `select public.is_salon_manager($1) v`, [A])).v,
  s1Schedule: (await one(S1, `select public.specialist_can($1,$2,'schedule') v`, [A, SP1])).v,
  mbManagesB: (await one(MB, `select public.is_salon_manager($1) v`, [B])).v,
  obManagesB: (await one(OB, `select public.is_salon_manager($1) v`, [B])).v,
};

await apply(files.find((f) => f.startsWith("0011")));
console.log("");

// 13. Existing access is kept
check(
  "13a legacy manager still manages A",
  before.maManagesA && (await one(MA, `select public.is_salon_manager($1) v`, [A])).v,
);
check(
  "13b specialist keeps schedule permission",
  before.s1Schedule &&
    (await one(S1, `select public.specialist_can($1,$2,'schedule') v`, [A, SP1])).v,
);
check(
  "13c owner and manager of B keep managing",
  before.obManagesB &&
    before.mbManagesB &&
    (await one(OB, `select public.is_salon_manager($1) v`, [B])).v &&
    (await one(MB, `select public.is_salon_manager($1) v`, [B])).v,
);
check(
  "13d roles read correctly",
  (await one(OB, `select public.my_salon_role($1) r`, [B])).r === "owner" &&
    (await one(MA, `select public.my_salon_role($1) r`, [A])).r === "manager",
);

// 1. Invitations
const spInv = await as(
  MB,
  `select public.invite_member($1,$2,'specialist',$3,'{"schedule":true}') id`,
  [B, SB.email, SPB],
);
allowed("1a manager invites a specialist (with permissions)", spInv);
const SBM = spInv.rows?.[0]?.id;
const rInv = await as(MB, `select public.invite_member($1,$2,'receptionist') id`, [B, RB.email]);
allowed("1b manager invites a receptionist", rInv);
const RBM = rInv.rows?.[0]?.id;
refused(
  "1c manager cannot invite a manager",
  await as(MB, `select public.invite_member($1,'x@example.com','manager')`, [B]),
);
refused(
  "1d nobody invites an owner",
  await as(OB, `select public.invite_member($1,'x@example.com','owner')`, [B]),
);
refused(
  "1e specialist cannot invite",
  await as(S1, `select public.invite_member($1,'y@example.com','receptionist')`, [A]),
);
refused(
  "1f bad email refused",
  await as(OB, `select public.invite_member($1,'not-an-email','receptionist')`, [B]),
);
refused(
  "1g specialist of another salon refused",
  await as(OB, `select public.invite_member($1,'z@example.com','specialist',$2)`, [B, SP2]),
);
check(
  "1h permissions stored on the invitation",
  (
    await superuser(`select can_edit_schedule, can_edit_services from salon_members where id=$1`, [
      SBM,
    ])
  ).rows[0]?.can_edit_schedule === true,
);
check(
  "1i invitee sees the invitation",
  (await as(SB, `select id from salon_members where status='invited'`)).rows?.some(
    (r) => r.id === SBM,
  ),
);

// 4. Duplicates
refused(
  "4a same email invited twice",
  await as(OB, `select public.invite_member($1,$2,'receptionist')`, [B, SB.email]),
);
refused(
  "4b same email in other case",
  await as(OB, `select public.invite_member($1,$2,'receptionist')`, [
    B,
    " Reception-B@Example.com ",
  ]),
);
refused(
  "4c active member's email refused",
  await as(OB, `select public.invite_member($1,$2,'receptionist')`, [B, MB.email]),
);
refused(
  "4d specialist with a live login refused",
  await as(OB, `select public.invite_member($1,'other@example.com','specialist',$2)`, [B, SPB]),
);

// 3. Another account
refused(
  "3a another account cannot accept",
  await as(X, `select public.respond_to_invitation($1,true)`, [SBM]),
);
refused(
  "3b another account cannot decline",
  await as(X, `select public.respond_to_invitation($1,false)`, [SBM]),
);
check(
  "3c invitation untouched",
  (await superuser(`select status, user_id from salon_members where id=$1`, [SBM])).rows[0]
    .status === "invited",
);
check(
  "3d another account does not see it",
  (await as(X, `select id from salon_members`)).rows?.length === 0,
);

// 2. Accept and decline
allowed(
  "2a specialist accepts",
  await as(SB, `select public.respond_to_invitation($1,true)`, [SBM]),
);
check(
  "2b accepted login has access",
  (await one(SB, `select public.specialist_can($1,$2,'schedule') v`, [B, SPB])).v === true,
);
refused(
  "2c cannot accept twice",
  await as(SB, `select public.respond_to_invitation($1,true)`, [SBM]),
);
allowed(
  "2d receptionist declines",
  await as(RB, `select public.respond_to_invitation($1,false)`, [RBM]),
);
check(
  "2e declined = no staff access",
  (await one(RB, `select public.is_salon_staff($1) v`, [B])).v === false,
);
const rInv2 = await as(MB, `select public.invite_member($1,$2,'receptionist') id`, [B, RB.email]);
allowed("2f declined person can be invited again", rInv2);
const RBM2 = rInv2.rows?.[0]?.id;
allowed("2g and accept", await as(RB, `select public.respond_to_invitation($1,true)`, [RBM2]));
check(
  "2h receptionist is staff but not manager",
  (await one(RB, `select public.is_salon_staff($1) v`, [B])).v === true &&
    (await one(RB, `select public.is_salon_manager($1) v`, [B])).v === false,
);
refused(
  "2i receptionist cannot edit salon settings",
  await as(RB, `update salons set name='x' where id=$1`, [B]),
);
refused(
  "2j receptionist cannot invite",
  await as(RB, `select public.invite_member($1,'q@example.com','receptionist')`, [B]),
);

// 5. Cancel
const pend = (
  await one(OB, `select public.invite_member($1,'pending@example.com','receptionist') id`, [B])
).id;
refused("5a stranger cannot cancel", await as(X, `select public.cancel_invitation($1)`, [pend]));
refused(
  "5b receptionist cannot cancel",
  await as(RB, `select public.cancel_invitation($1)`, [pend]),
);
allowed(
  "5c manager cancels a pending invitation",
  await as(MB, `select public.cancel_invitation($1)`, [pend]),
);
const PENDING = { id: "e0000000-0000-0000-0000-000000000099", email: "pending@example.com" };
await superuser(`insert into auth.users values ($1,$2)`, [PENDING.id, PENDING.email]);
refused(
  "5d cancelled invitation cannot be accepted",
  await as(PENDING, `select public.respond_to_invitation($1,true)`, [pend]),
);
refused(
  "5e an accepted membership is not cancelled",
  await as(MB, `select public.cancel_invitation($1)`, [SBM]),
);
const mgrInv = (
  await one(OB, `select public.invite_member($1,'newmgr@example.com','manager') id`, [B])
).id;
refused(
  "5f manager cannot cancel a manager invitation",
  await as(MB, `select public.cancel_invitation($1)`, [mgrInv]),
);
allowed("5g owner can", await as(OB, `select public.cancel_invitation($1)`, [mgrInv]));

// 6. Roles and permissions
allowed(
  "6a manager changes a specialist's permissions",
  await as(MB, `select public.set_member_permissions($1,'{"schedule":false,"time_off":true}')`, [
    SBM,
  ]),
);
check(
  "6b new permissions apply at once",
  (
    await one(
      SB,
      `select public.specialist_can($1,$2,'schedule') s, public.specialist_can($1,$2,'time_off') t`,
      [B, SPB],
    )
  ).s === false,
);
refused(
  "6c specialist cannot change own permissions",
  await as(SB, `select public.set_member_permissions($1,'{"schedule":true}')`, [SBM]),
);
refused(
  "6d direct update of permissions refused",
  await as(MB, `update salon_members set can_edit_schedule=true where id=$1`, [SBM]),
);
allowed(
  "6e owner makes the receptionist a manager",
  await as(OB, `select public.set_member_role($1,'manager')`, [RBM2]),
);
check(
  "6f role took effect",
  (await one(RB, `select public.is_salon_manager($1) v`, [B])).v === true,
);
allowed(
  "6g owner turns them back into receptionist",
  await as(OB, `select public.set_member_role($1,'receptionist')`, [RBM2]),
);

// 9. Unauthorized role changes
const MBM = mbInvite;
refused(
  "9a manager cannot promote self to owner",
  await as(MB, `select public.set_member_role($1,'owner')`, [MBM]),
);
refused(
  "9b manager cannot promote the receptionist",
  await as(MB, `select public.set_member_role($1,'manager')`, [RBM2]),
);
refused(
  "9c receptionist cannot promote self",
  await as(RB, `select public.set_member_role($1,'manager')`, [RBM2]),
);
refused(
  "9d direct role update refused",
  await as(MB, `update salon_members set role='owner' where id=$1`, [MBM]),
);
refused(
  "9e direct insert refused",
  await as(
    MB,
    `insert into salon_members (salon_id,email,role,status) values ($1,'h@example.com','owner','active')`,
    [B],
  ),
);
refused(
  "9f specialist role cannot be changed",
  await as(OB, `select public.set_member_role($1,'manager')`, [SBM]),
);
refused(
  "9g specialist role cannot be set",
  await as(OB, `select public.set_member_role($1,'specialist')`, [RBM2]),
);
refused(
  "9i stranger cannot change a role",
  await as(X, `select public.set_member_role($1,'owner')`, [MBM]),
);
refused(
  "9j stranger cannot change permissions",
  await as(X, `select public.set_member_permissions($1,'{"define":true}')`, [SBM]),
);
refused(
  "9k stranger cannot remove a member",
  await as(X, `select public.remove_member($1)`, [MBM]),
);
check(
  "9h roles unchanged",
  (await superuser(`select role from salon_members where id=$1`, [MBM])).rows[0].role === "manager",
);

// 8. Last owner
const OBM = (
  await superuser(`select id from salon_members where salon_id=$1 and role='owner'`, [B])
).rows[0].id;
refused(
  "8a owner cannot demote self as last owner",
  await as(OB, `select public.set_member_role($1,'manager')`, [OBM]),
);
refused(
  "8b owner cannot leave as last owner",
  await as(OB, `select public.remove_member($1)`, [OBM]),
);
refused(
  "8c manager cannot remove the owner",
  await as(MB, `select public.remove_member($1)`, [OBM]),
);
refused(
  "8d direct delete of the owner refused",
  await as(OB, `delete from salon_members where id=$1`, [OBM]),
);
refused(
  "8e even the service role cannot drop the last owner",
  await superuser(`update salon_members set status='removed' where id=$1`, [OBM]).then(
    () => ({ ok: true, n: 1 }),
    (e) => ({ ok: false, err: e.message }),
  ),
);
refused(
  "8f admin cannot remove the last owner either",
  await as(ADM, `select public.remove_member($1)`, [OBM]),
);
// Ownership handover: invite, accept, promote, then the first owner may step down.
const ob2Inv = (await one(OB, `select public.invite_member($1,$2,'manager') id`, [B, OB2.email]))
  .id;
await as(OB2, `select public.respond_to_invitation($1,true)`, [ob2Inv]);
allowed(
  "8g owner makes another member owner",
  await as(OB, `select public.set_member_role($1,'owner')`, [ob2Inv]),
);
allowed(
  "8h then the first owner may step down",
  await as(OB, `select public.set_member_role($1,'manager')`, [OBM]),
);
refused(
  "8i the new sole owner cannot be removed by a manager",
  await as(OB, `select public.remove_member($1)`, [ob2Inv]),
);
refused(
  "8j last manager of an owner-less salon cannot leave",
  await as(
    MA,
    `select public.remove_member(id) from salon_members where salon_id=$1 and role='manager'`,
    [A],
  ),
);

// 7. Removal and loss of access
allowed(
  "7a manager removes the specialist",
  await as(MB, `select public.remove_member($1,'left the salon')`, [SBM]),
);
check(
  "7b removed specialist loses access immediately",
  (
    await one(
      SB,
      `select public.specialist_can($1,$2,'schedule') s, public.is_salon_staff($1) st`,
      [B, SPB],
    )
  ).st === false,
);
refused(
  "7c removed specialist cannot change their schedule",
  await as(
    SB,
    `insert into work_hours (specialist_id, weekday, start_min, end_min) values ($1,1,600,700)`,
    [SPB],
  ),
);
allowed(
  "7d the same specialist can get a new login",
  await as(MB, `select public.invite_member($1,'spec-b-new@example.com','specialist',$2)`, [
    B,
    SPB,
  ]),
);
allowed("7e a receptionist leaves", await as(RB, `select public.remove_member($1)`, [RBM2]));
check(
  "7f left = no staff access",
  (await one(RB, `select public.is_salon_staff($1) v`, [B])).v === false,
);
refused(
  "7g manager cannot remove another manager",
  await as(MB, `select public.remove_member($1)`, [OBM]),
);
refused("7h removing twice refused", await as(MB, `select public.remove_member($1)`, [SBM]));

// 10. Cross-salon
refused(
  "10a manager of B cannot invite to A",
  await as(MB, `select public.invite_member($1,'k@example.com','receptionist')`, [A]),
);
refused(
  "10b manager of A cannot see B's members",
  await as(MA, `select * from public.salon_member_list($1)`, [B]),
);
check(
  "10c manager of A reads no row of B",
  (await as(MA, `select id from salon_members where salon_id=$1`, [B])).rows?.length === 0,
);
refused(
  "10d manager of A cannot read B's history",
  await as(MA, `select * from public.salon_member_history($1)`, [B]),
);
check(
  "10e manager of A reads no history row of B",
  (await as(MA, `select id from salon_member_events where salon_id=$1`, [B])).rows?.length === 0,
);
const s1Row = (
  await superuser(
    `select id from salon_members where salon_id=$1 and role='specialist' and specialist_id=$2`,
    [A, SP1],
  )
).rows[0].id;
refused(
  "10f manager of B cannot remove A's specialist",
  await as(MB, `select public.remove_member($1)`, [s1Row]),
);
refused(
  "10g manager of B cannot change A's permissions",
  await as(MB, `select public.set_member_permissions($1,'{"schedule":false}')`, [s1Row]),
);
refused(
  "10h specialist cannot read the member list",
  await as(S1, `select * from public.salon_member_list($1)`, [A]),
);
allowed(
  "10i manager of B reads B's list",
  await as(MB, `select * from public.salon_member_list($1)`, [B]),
);

// 11. History
const ev = (
  await superuser(
    `select action, actor_user_id, old_role, new_role, old_permissions, new_permissions, note, member_id
                               from salon_member_events where salon_id=$1 order by created_at, id`,
    [B],
  )
).rows;
const has = (action, f = () => true) => ev.some((e) => e.action === action && f(e));
check(
  "11a invitation recorded with actor",
  has("invited", (e) => e.member_id === SBM && e.actor_user_id === MB.id),
);
check(
  "11b accept recorded",
  has("accepted", (e) => e.member_id === SBM && e.actor_user_id === SB.id),
);
check(
  "11c decline recorded",
  has("declined", (e) => e.member_id === RBM),
);
check(
  "11d cancel recorded",
  has("invitation_cancelled", (e) => e.member_id === pend && e.actor_user_id === MB.id),
);
check(
  "11e role change with old and new",
  has(
    "role_changed",
    (e) => e.member_id === RBM2 && e.old_role === "receptionist" && e.new_role === "manager",
  ),
);
check(
  "11f permission change with old and new",
  has(
    "permissions_changed",
    (e) =>
      e.member_id === SBM &&
      e.old_permissions?.schedule === true &&
      e.new_permissions?.schedule === false,
  ),
);
check(
  "11g removal recorded with note",
  has(
    "removed",
    (e) => e.member_id === SBM && e.note === "left the salon" && e.actor_user_id === MB.id,
  ),
);
check(
  "11h leaving recorded as left",
  has("left", (e) => e.member_id === RBM2 && e.actor_user_id === RB.id),
);
check(
  "11i refused actions leave no event",
  !ev.some((e) => e.action === "role_changed" && e.member_id === MBM),
);
refused(
  "11k a manager cannot write history",
  await as(
    MB,
    `insert into salon_member_events (salon_id, member_id, action) values ($1,$2,'added')`,
    [B, MBM],
  ),
);
refused(
  "11l a manager cannot edit history",
  await as(MB, `update salon_member_events set note='x' where salon_id=$1`, [B]),
);
refused(
  "11m a manager cannot delete history",
  await as(MB, `delete from salon_member_events where salon_id=$1`, [B]),
);
check(
  "11n history readable by managers",
  ((await as(MB, `select * from public.salon_member_history($1)`, [B])).rows?.length ?? 0) >= 10,
);
check(
  "11o names shown in history",
  (
    await as(MB, `select actor from public.salon_member_history($1) where action='invited'`, [B])
  ).rows?.some((r) => r.actor === "مالک ب" || r.actor === MB.email),
);
refused("11p specialist cannot read history", await as(S1, `select * from salon_member_events`));

// 12. Account deletion: rows go with the account, recorded, even for the last owner (admin fixes).
const gInv = (
  await one(MB, `select public.invite_member($1,$2,'receptionist') id`, [B, GONE.email])
).id;
await as(GONE, `select public.respond_to_invitation($1,true)`, [gInv]);
await superuser(`delete from auth.users where id=$1`, [GONE.id]);
check(
  "12a deleted account's membership is gone",
  (await superuser(`select count(*)::int n from salon_members where id=$1`, [gInv])).rows[0].n ===
    0,
);
check(
  "12b and recorded as deleted",
  (
    await superuser(
      `select count(*)::int n from salon_member_events where member_id=$1 and action='deleted'`,
      [gInv],
    )
  ).rows[0].n === 1,
);
const solo = (
  await one(X, `select salon_id from public.register_salon('سالن تک','تهران','x','09121111111')`)
).salon_id;
check(
  "11j owner recorded at registration",
  (
    await superuser(
      `select count(*)::int n from salon_member_events where salon_id=$1 and action='added' and new_role='owner' and actor_user_id=$2`,
      [solo, X.id],
    )
  ).rows[0].n === 1,
);
await superuser(`delete from auth.users where id=$1`, [X.id]);
check(
  "12c deleting the sole owner's account is not blocked",
  (await superuser(`select count(*)::int n from salon_members where salon_id=$1`, [solo])).rows[0]
    .n === 0,
);
await superuser(`delete from salons where id=$1`, [solo]);
check(
  "12d deleting a salon removes its history",
  (await superuser(`select count(*)::int n from salon_member_events where salon_id=$1`, [solo]))
    .rows[0].n === 0,
);

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
