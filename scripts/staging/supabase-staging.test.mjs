// Real integration checks against a Supabase STAGING project (Auth, PostgREST, Storage).
// Never point this at production. Reads only environment variables:
//   STAGING_URL          https://<ref>.supabase.co
//   STAGING_ANON_KEY     anon key of the staging project
//   STAGING_SERVICE_KEY  service_role key, used ONLY to create confirmed test users,
//                        add the test platform admin and ban a test user (test setup).
// Run: node scripts/staging/supabase-staging.test.mjs
const URL_ = process.env.STAGING_URL;
const ANON = process.env.STAGING_ANON_KEY;
const SERVICE = process.env.STAGING_SERVICE_KEY;
if (!URL_ || !ANON || !SERVICE)
  throw new Error("set STAGING_URL, STAGING_ANON_KEY, STAGING_SERVICE_KEY");
if (/glowtime|lovable/i.test(URL_)) throw new Error("refusing: looks like production");

const run = Date.now().toString(36);
const PASS = "Staging-Test-9x!";
let ok = 0,
  bad = 0,
  skipped = 0;
const results = [];
const createdUserIds = [];
const createdSalonIds = [];
const createdStoragePaths = [];
const signupEmail = `signup.${run}@staging.salonos.test`;
let phoneFieldOriginal = null;
let phoneRequiredOriginal = null;
// Supabase's built-in mailer only sends to project team members; without custom SMTP the
// email endpoints refuse test addresses. Those checks are reported as SKIP, never as PASS.
const noSmtp = (r) =>
  r.status === 400 && /email_address_(invalid|not_authorized)/.test(JSON.stringify(r.json));
function skip(name, why) {
  skipped++;
  results.push(`SKIP ${name}  -> ${why}`);
}
function check(name, cond, info = "") {
  if (cond) ok++;
  else bad++;
  results.push(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : "  -> " + info}`);
}

async function req(path, { method = "GET", token, body, headers = {}, key = ANON, raw } = {}) {
  const h = { apikey: key, Authorization: `Bearer ${token || key}`, ...headers };
  if (body !== undefined && !raw) h["Content-Type"] = "application/json";
  const r = await fetch(URL_ + path, {
    method,
    headers: h,
    body: raw ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: r.status, json };
}
const rpc = (fn, args, token) => req(`/rest/v1/rpc/${fn}`, { method: "POST", token, body: args });
const sel = (q, token) => req(`/rest/v1/${q}`, { token });
const isErr = (r) => r.status >= 400;
const brief = (r) => `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`;

async function makeUser(tag) {
  const email = `${tag}.${run}@staging.salonos.test`;
  const c = await req("/auth/v1/admin/users", {
    method: "POST",
    key: SERVICE,
    body: { email, password: PASS, email_confirm: true },
  });
  if (isErr(c)) throw new Error(`create ${tag}: ${brief(c)}`);
  if (c.json.id) createdUserIds.push(c.json.id);
  const s = await req("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password: PASS },
  });
  if (isErr(s)) throw new Error(`login ${tag}: ${brief(s)}`);
  return { id: c.json.id, email, token: s.json.access_token, refresh: s.json.refresh_token };
}

// ---------- Setup ----------
try {
const [owner1, owner2, recep, admin, stranger] = await Promise.all(
  ["owner1", "owner2", "recep", "admin", "stranger"].map(makeUser),
);
const pa = await req("/rest/v1/platform_admins", {
  method: "POST",
  key: SERVICE,
  body: { user_id: admin.id, note: "staging test" },
});
if (isErr(pa)) throw new Error("platform admin setup: " + brief(pa));

// ---------- A. anon / RLS ----------
const pub = await sel("salons?select=id,slug,status&slug=eq.negar");
check(
  "A1 anon reads the approved public salon",
  pub.status === 200 && pub.json.length === 1,
  brief(pub),
);
const publicSalon = pub.json[0]?.id;
for (const t of [
  "salon_members",
  "profiles",
  "bookings",
  "booking_items",
  "salon_member_events",
  "platform_admins",
  "admin_audit_log",
  "salon_registration_values",
]) {
  const r = await sel(`${t}?select=*&limit=5`);
  check(
    `A2 anon sees no rows in ${t}`,
    isErr(r) || (Array.isArray(r.json) && r.json.length === 0),
    brief(r),
  );
}
const ins = await req("/rest/v1/salons", { method: "POST", body: { name: "x", slug: `x-${run}` } });
check("A3 anon cannot insert a salon", isErr(ins), brief(ins));
const fold = await rpc("can_manage_salon_folder", { _folder: publicSalon });
check("A4 anon cannot call can_manage_salon_folder (0015)", isErr(fold), brief(fold));
const reg = await rpc("register_salon", { _name: "anon salon" });
check("A5 anon cannot register a salon", isErr(reg), brief(reg));
const busy = await rpc("get_busy_intervals", {
  p_salon: publicSalon,
  p_from: "2026-12-20",
  p_to: "2026-12-21",
});
check("A6 anon reads busy intervals of a public salon", busy.status === 200, brief(busy));
const det = await rpc("salon_public_details", { _salon: publicSalon });
check("A7 anon reads public salon details", det.status === 200, brief(det));
const svc = await sel(`services?select=id&salon_id=eq.${publicSalon}`);
check("A8 anon reads public services", svc.status === 200 && svc.json.length > 0, brief(svc));

// ---------- B. Auth ----------
const su = await req("/auth/v1/signup", {
  method: "POST",
  body: { email: signupEmail, password: PASS },
});
if (su.json?.id) createdUserIds.push(su.json.id);
if (noSmtp(su) || su.status === 429)
  skip("B1 sign-up with email confirmation", "needs custom SMTP on staging");
else
  check(
    "B1 sign-up accepted, no session until email confirmed",
    su.status === 200 && !su.json.access_token,
    brief(su),
  );
const shortPw = await req("/auth/v1/signup", {
  method: "POST",
  body: { email: `short.${run}@staging.salonos.test`, password: "Ab1!xyz" },
});
check("B2 password under 8 characters rejected", isErr(shortPw), brief(shortPw));
const wrong = await req("/auth/v1/token?grant_type=password", {
  method: "POST",
  body: { email: owner1.email, password: "wrong-password-1" },
});
check("B3 wrong password rejected", wrong.status === 400, brief(wrong));
const rec = await req("/auth/v1/recover", { method: "POST", body: { email: owner2.email } });
if (noSmtp(rec) || rec.status === 429)
  skip("B4 password recovery email", "needs custom SMTP on staging");
else check("B4 password recovery request accepted", rec.status === 200, brief(rec));

// ---------- C. Salon registration ----------
const s1 = await rpc(
  "register_salon",
  { _name: `Staging Salon A ${run}`, _city: "Tehran" },
  owner1.token,
);
check("C1 owner1 registers a salon", s1.status === 200 && s1.json[0]?.salon_id, brief(s1));
const s2 = await rpc(
  "register_salon",
  { _name: `Staging Salon B ${run}`, _city: "Tehran" },
  owner2.token,
);
check("C2 owner2 registers a salon", s2.status === 200 && s2.json[0]?.salon_id, brief(s2));
const salonA = s1.json[0]?.salon_id,
  salonB = s2.json[0]?.salon_id;
if (salonA) createdSalonIds.push(salonA);
if (salonB) createdSalonIds.push(salonB);
const cross = await sel(`salons?select=id&id=eq.${salonA}`, owner2.token);
check(
  "C3 owner2 cannot read owner1's draft salon",
  cross.status === 200 && cross.json.length === 0,
  brief(cross),
);
const anonDraft = await sel(`salons?select=id&id=eq.${salonA}`);
check(
  "C4 anon cannot read a draft salon",
  anonDraft.status === 200 && anonDraft.json.length === 0,
  brief(anonDraft),
);
const sub = await rpc("submit_salon_for_review", { _salon: salonA }, owner1.token);
// Only "name" is required to submit by default, so a named salon can be submitted.
check(
  "C5 owner submits a salon whose submit-required fields are filled",
  sub.status === 200 && Array.isArray(sub.json) && sub.json.length === 0,
  brief(sub),
);
// Capture the existing global field value before temporarily changing it.
const phoneField = await sel("salon_registration_fields?select=required_to_activate,updated_by,updated_at&key=eq.phone", admin.token);
phoneFieldOriginal = phoneField.json?.[0] ?? null;
phoneRequiredOriginal = phoneFieldOriginal?.required_to_activate ?? null;
// Make "phone" required for approval for this check, then restore its exact original value.
const req1 = await rpc(
  "admin_update_registration_field",
  { _key: "phone", _changes: { required_to_activate: true }, _reason: "staging integration test" },
  admin.token,
);
check("C5a admin makes a field required for approval", req1.status < 300, brief(req1));
const act = await rpc(
  "salon_missing_fields",
  { _salon: salonA, _purpose: "activate" },
  owner1.token,
);
check(
  "C5b fields required for approval are still reported missing",
  act.status === 200 && Array.isArray(act.json) && act.json.length > 0,
  brief(act),
);
const appr = await rpc(
  "review_salon",
  { _salon: salonA, _action: "approve", _note: "" },
  admin.token,
);
check(
  "C5c admin cannot approve while approval-required fields are missing",
  isErr(appr),
  brief(appr),
);
const req0 = await rpc(
  "admin_update_registration_field",
  {
    _key: "phone",
    _changes: { required_to_activate: phoneRequiredOriginal },
    _reason: "staging integration test: restore",
  },
  admin.token,
);
check("C5d admin restores the field setting (audit logged)", req0.status < 300, brief(req0));
const audit = await sel("admin_audit_log?select=id&limit=1", admin.token);
check(
  "C5e audit log readable by admin and has entries",
  audit.status === 200 && audit.json.length > 0,
  brief(audit),
);
const direct = await req(`/rest/v1/salons?id=eq.${salonA}`, {
  method: "PATCH",
  token: owner1.token,
  body: { status: "approved" },
  headers: { Prefer: "return=representation" },
});
const after = await sel(`salons?select=status&id=eq.${salonA}`, owner1.token);
check(
  "C6 owner cannot approve own salon by a direct update (0016)",
  isErr(direct) && after.json[0]?.status === "pending_review",
  brief(direct) + " status=" + after.json[0]?.status,
);
const okUpd = await req(`/rest/v1/salons?id=eq.${salonA}`, {
  method: "PATCH",
  token: owner1.token,
  body: { show_durations: true },
  headers: { Prefer: "return=representation" },
});
check(
  "C6b owner can still change an allowed settings column",
  okUpd.status === 200 && okUpd.json.length === 1,
  brief(okUpd),
);
const prof = await req("/rest/v1/profiles", {
  method: "POST",
  token: owner1.token,
  body: {
    user_id: owner1.id,
    full_name: "Owner One",
    phone: "09120000000",
    phone_verified_at: new Date().toISOString(),
  },
});
check("C6c user cannot mark own phone as verified (0016)", isErr(prof), brief(prof));
const rv = await rpc(
  "review_salon",
  { _salon: salonA, _action: "approve", _note: "" },
  owner1.token,
);
check("C7 non-admin cannot review a salon", isErr(rv), brief(rv));
const rvB = await rpc(
  "review_salon",
  { _salon: salonB, _action: "approve", _note: "" },
  owner2.token,
);
check("C8 owner2 cannot review own salon", isErr(rvB), brief(rvB));
const mis = await rpc(
  "salon_missing_fields",
  { _salon: salonA, _purpose: "activate" },
  owner2.token,
);
check(
  "C9 owner2 cannot read salon A's missing fields",
  isErr(mis) || mis.json === null || (Array.isArray(mis.json) && mis.json.length === 0),
  brief(mis),
);
const af = await rpc("admin_registration_fields", {}, admin.token);
check(
  "C10 platform admin lists registration fields",
  af.status === 200 && Array.isArray(af.json) && af.json.length > 0,
  brief(af),
);
const af2 = await rpc("admin_registration_fields", {}, owner1.token);
check("C11 salon owner cannot list admin registration fields", isErr(af2), brief(af2));
const nf = await rpc(
  "admin_create_registration_field",
  {
    _key: `staging_${run}`,
    _label: "Staging test field",
    _kind: "text",
    _stage: "details",
    _required_to_submit: false,
    _required_to_activate: false,
    _needs_admin_review: false,
    _is_private: true,
    _reason: "staging integration test",
  },
  owner1.token,
);
check("C12 salon owner cannot create a registration field", isErr(nf), brief(nf));
const direct2 = await req("/rest/v1/salon_registration_fields", {
  method: "POST",
  token: admin.token,
  body: { key: `d_${run}`, label: "d" },
});
check(
  "C13 even admin cannot insert fields directly (functions only)",
  isErr(direct2),
  brief(direct2),
);
const rej = await rpc(
  "review_salon",
  { _salon: salonB, _action: "reject", _note: "staging test rejection" },
  admin.token,
);
check(
  "C14 admin can act on a submitted-or-draft salon (reject/needs-info), or gets a clear rule error",
  rej.status === 200 || (isErr(rej) && typeof rej.json === "object"),
  brief(rej),
);

// ---------- D. Membership ----------
const inv = await rpc(
  "invite_member",
  { _salon: salonA, _email: recep.email, _role: "receptionist" },
  owner1.token,
);
check(
  "D1 owner invites a receptionist",
  inv.status === 200 && typeof inv.json === "string",
  brief(inv),
);
const invX = await rpc(
  "invite_member",
  { _salon: salonA, _email: stranger.email, _role: "manager" },
  owner2.token,
);
check("D2 owner of another salon cannot invite into salon A", isErr(invX), brief(invX));
const acc = await rpc("respond_to_invitation", { _member: inv.json, _accept: true }, recep.token);
check("D3 invitee accepts", acc.status === 200, brief(acc));
const accX = await rpc(
  "respond_to_invitation",
  { _member: inv.json, _accept: true },
  stranger.token,
);
check("D4 stranger cannot answer someone else's invitation", isErr(accX), brief(accX));
const list = await rpc("salon_member_list", { _salon: salonA }, owner1.token);
check("D5 owner lists members", list.status === 200 && list.json.length >= 2, brief(list));
const listX = await rpc("salon_member_list", { _salon: salonA }, owner2.token);
check(
  "D6 other salon's owner cannot list members",
  isErr(listX) || (Array.isArray(listX.json) && listX.json.length === 0),
  brief(listX),
);
const ownerRow = (list.json || []).find((m) => m.is_me);
const recepRow = (list.json || []).find((m) => m.role === "receptionist");
const rmOwner = await rpc("remove_member", { _member: ownerRow?.id }, recep.token);
check("D7 receptionist cannot remove the owner", isErr(rmOwner), brief(rmOwner));
const selfRm = await rpc("remove_member", { _member: ownerRow?.id }, owner1.token);
check("D8 last active owner cannot leave or be removed", isErr(selfRm), brief(selfRm));
const role = await rpc(
  "set_member_role",
  { _member: recepRow?.id, _role: "manager" },
  owner1.token,
);
check("D9 owner changes receptionist to manager", role.status === 200, brief(role));
const memIns = await req("/rest/v1/salon_members", {
  method: "POST",
  token: owner1.token,
  body: { salon_id: salonA, email: `x.${run}@staging.salonos.test`, role: "manager" },
});
check("D10 direct insert into salon_members is blocked", isErr(memIns), brief(memIns));
const evIns = await req("/rest/v1/salon_member_events", {
  method: "POST",
  token: owner1.token,
  body: { salon_id: salonA, action: "invited" },
});
check("D11 direct insert into member history is blocked", isErr(evIns), brief(evIns));
const leave = await rpc("remove_member", { _member: recepRow?.id, _note: "leaving" }, recep.token);
check("D12 member leaves voluntarily", leave.status === 200, brief(leave));
const hist = await rpc("salon_member_history", { _salon: salonA }, owner1.token);
check(
  "D13 history records invite, accept, role change and leave",
  hist.status === 200 &&
    ["invited", "accepted", "role_changed", "left"].every((a) =>
      hist.json.some((e) => e.action === a),
    ),
  brief(hist),
);
const histX = await rpc("salon_member_history", { _salon: salonA }, owner2.token);
check(
  "D14 other salon cannot read member history",
  isErr(histX) || (Array.isArray(histX.json) && histX.json.length === 0),
  brief(histX),
);

// ---------- E. Bookings ----------
const mb = await rpc("my_bookings", {}, stranger.token);
check("E1 a new customer has no bookings", mb.status === 200 && mb.json.length === 0, brief(mb));
const ccb = await rpc(
  "create_customer_booking",
  { p_salon: publicSalon, p_day: "2026-12-30", p_user: stranger.id, p_items: [] },
  stranger.token,
);
check(
  "E2 customers cannot call create_customer_booking directly (server only)",
  isErr(ccb),
  brief(ccb),
);
const cb = await rpc("create_booking", {
  p_salon: publicSalon,
  p_day: "2026-12-30",
  p_name: "x",
  p_phone: "09000000000",
  p_items: [],
});
check("E3 anon cannot call create_booking directly", isErr(cb), brief(cb));
const bk = await sel("bookings?select=id", owner2.token);
check(
  "E4 owner of salon B sees no bookings of other salons",
  bk.status === 200 && bk.json.length === 0,
  brief(bk),
);

// ---------- F. Storage ----------
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
const up = await req(`/storage/v1/object/salon-private/${salonA}/staging-${run}.png`, {
  method: "POST",
  token: owner1.token,
  raw: true,
  body: png,
  headers: { "Content-Type": "image/png" },
});
if (up.status === 200) createdStoragePaths.push(`salon-private/${salonA}/staging-${run}.png`);
check("F1 salon owner uploads a private file to own folder", up.status === 200, brief(up));
const upX = await req(`/storage/v1/object/salon-private/${salonA}/intruder-${run}.png`, {
  method: "POST",
  token: owner2.token,
  raw: true,
  body: png,
  headers: { "Content-Type": "image/png" },
});
check("F2 other salon cannot upload into salon A folder", isErr(upX), brief(upX));
const dl = await req(
  `/storage/v1/object/authenticated/salon-private/${salonA}/staging-${run}.png`,
  { token: owner1.token },
);
check("F3 owner downloads own private file", dl.status === 200, brief(dl));
const dlX = await req(
  `/storage/v1/object/authenticated/salon-private/${salonA}/staging-${run}.png`,
  { token: owner2.token },
);
check("F4 other salon cannot download it", isErr(dlX), brief(dlX));
const dlA = await req(`/storage/v1/object/public/salon-private/${salonA}/staging-${run}.png`);
check("F5 anon cannot download it", isErr(dlA), brief(dlA));
const bucket = await req("/storage/v1/bucket/salon-private", { key: SERVICE });
const txt = await req(`/storage/v1/object/salon-private/${salonA}/bad-${run}.html`, {
  method: "POST",
  token: owner1.token,
  raw: true,
  body: "<script>x</script>",
  headers: { "Content-Type": "text/html" },
});
check("F7 disallowed file type rejected by Storage (0017)", isErr(txt), brief(txt));
const big = await req(`/storage/v1/object/salon-private/${salonA}/big-${run}.pdf`, {
  method: "POST",
  token: owner1.token,
  raw: true,
  body: Buffer.alloc(5 * 1024 * 1024 + 10),
  headers: { "Content-Type": "application/pdf" },
});
check("F8 file over 5 MB rejected by Storage (0017)", isErr(big), brief(big));
check(
  "F6 bucket has a file size limit and allowed file types",
  !!bucket.json?.file_size_limit &&
    Array.isArray(bucket.json?.allowed_mime_types) &&
    bucket.json.allowed_mime_types.length > 0,
  brief(bucket),
);

// ---------- G. Sessions and suspension ----------
const out = await req("/auth/v1/logout?scope=global", { method: "POST", token: owner2.token });
check("G1 sign-out of all sessions", out.status === 204, brief(out));
const ref = await req("/auth/v1/token?grant_type=refresh_token", {
  method: "POST",
  body: { refresh_token: owner2.refresh },
});
check("G2 refresh token no longer works after sign-out", isErr(ref), brief(ref));
const ban = await req(`/auth/v1/admin/users/${stranger.id}`, {
  method: "PUT",
  key: SERVICE,
  body: { ban_duration: "24h" },
});
const banLogin = await req("/auth/v1/token?grant_type=password", {
  method: "POST",
  body: { email: stranger.email, password: PASS },
});
check("G3 suspended user cannot sign in", ban.status === 200 && isErr(banLogin), brief(banLogin));
const banRef = await req("/auth/v1/token?grant_type=refresh_token", {
  method: "POST",
  body: { refresh_token: stranger.refresh },
});
check("G4 suspended user cannot refresh the session", isErr(banRef), brief(banRef));
const banOld = await rpc("my_bookings", {}, stranger.token);
results.push(
  `INFO G5 suspended user's existing access token still works until it expires: ${banOld.status === 200 ? "yes (known ~1h window)" : "no"}`,
);

} catch (error) {
  check("script error", false, String(error).slice(0, 300));
} finally {
  const cleanupErrors = [];
  const clean = async (label, action) => {
    try {
      const result = await action();
      if (result && isErr(result)) throw new Error(brief(result));
    } catch (error) {
      cleanupErrors.push(`${label}: ${String(error).slice(0, 220)}`);
    }
  };

  if (phoneFieldOriginal) {
    await clean("restore original phone registration-field row", () =>
      req("/rest/v1/salon_registration_fields?key=eq.phone", {
        method: "PATCH",
        key: SERVICE,
        body: {
          required_to_activate: phoneFieldOriginal.required_to_activate,
          updated_by: phoneFieldOriginal.updated_by,
          updated_at: phoneFieldOriginal.updated_at,
        },
        headers: { Prefer: "return=minimal" },
      }),
    );
  }
  for (const path of createdStoragePaths) {
    await clean("remove run-owned Storage object", () =>
      req(`/storage/v1/object/${path}`, { method: "DELETE", key: SERVICE }),
    );
  }
  for (const id of createdUserIds) {
    await clean("remove run-owned platform-admin row", () =>
      req(`/rest/v1/platform_admins?user_id=eq.${id}`, { method: "DELETE", key: SERVICE }),
    );
    await clean("remove run-owned audit rows", () =>
      req(`/rest/v1/admin_audit_log?actor_user_id=eq.${id}`, { method: "DELETE", key: SERVICE }),
    );
  }
  for (const id of createdSalonIds) {
    await clean("remove run-owned salon audit rows", () =>
      req(`/rest/v1/admin_audit_log?salon_id=eq.${id}`, { method: "DELETE", key: SERVICE }),
    );
    await clean("remove exact run-owned salon", () =>
      req(`/rest/v1/salons?id=eq.${id}`, { method: "DELETE", key: SERVICE }),
    );
  }
  for (const id of createdUserIds) {
    await clean("remove run-owned Auth user", () =>
      req(`/auth/v1/admin/users/${id}`, { method: "DELETE", key: SERVICE }),
    );
  }

  if (cleanupErrors.length) {
    bad += cleanupErrors.length;
    results.push(...cleanupErrors.map((message) => `FAIL cleanup ${message}`));
  } else {
    results.push("PASS cleanup: exact run-owned users, salons, admin rows and Storage objects removed; original field setting restored");
  }
  console.log(results.join("\n"));
  console.log(`\n${ok} passed, ${bad} failed, ${skipped} skipped (run ${run})`);
  process.exitCode = bad ? 1 : 0;
}
