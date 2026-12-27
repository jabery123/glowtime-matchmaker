// Mobile identity end to end, in real Chromium, against a LOCAL Supabase stand-in (real Supabase Auth
// / GoTrue, PostgREST and Postgres 17 with drizzle 0000-0019; see README.md). The OTP leaves through
// Supabase Auth's Send SMS hook to the local gateway, which keeps it for the test: no SMS is sent and
// neither staging nor production is touched. Usage: APP_URL=http://127.0.0.1:8090 node this-file.
import { chromium } from "playwright";
import pg from "pg";
import fs from "fs";

const APP = process.env.APP_URL ?? "http://127.0.0.1:8090";
const API = process.env.LOCAL_SUPABASE_URL ?? "http://127.0.0.1:54321";
const HOOK = process.env.LOCAL_SMS_HOOK ?? "http://127.0.0.1:54400";
const ANON = process.env.ANON_KEY;
const SERVICE = process.env.SERVICE_KEY;
const SHOTS = process.env.SHOTS;
if (!ANON || !SERVICE) throw new Error("source keys.env first");
if (!/^http:\/\/127\.0\.0\.1:/.test(API)) throw new Error("local stand-in only");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const db = new pg.Client({
  host: "127.0.0.1",
  port: 54329,
  user: "postgres",
  database: "postgres",
});
await db.connect();
const q = (s, p = []) => db.query(s, p).then((r) => r.rows);
const gotrue = (method, path, body, token = ANON) =>
  fetch(`${API}/auth/v1${path}`, {
    method,
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const rest = (path, token, body) =>
  fetch(`${API}/rest/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const lastCode = async (mobile) =>
  (await fetch(`${HOOK}/last?phone=98${mobile.slice(1)}`).then((r) => r.json()))?.code;
async function waitCode(mobile, before) {
  for (let i = 0; i < 40; i++) {
    const c = await lastCode(mobile);
    if (c && c !== before) return c;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no code for ${mobile}`);
}

const results = [];
const ok = (name, pass, info = "") => {
  results.push({ name, pass, info });
  console.log(pass ? "PASS" : "FAIL", name, info);
};
const run = Date.now() % 100000;
const mob = (n) => `0913${String(run).padStart(5, "0")}${String(n).padStart(2, "0")}`;
const PW = "Mobile-pass-2026";
const N1 = mob(1),
  N2 = mob(2),
  N3 = mob(3),
  P = mob(4),
  Q = mob(5),
  R = mob(6),
  LM = mob(7);
const L = { email: `legacy-${run}@local.test`, pw: "Legacy-pass-2026" };
const L2 = { email: `legacy2-${run}@local.test`, pw: "Legacy2-pass-2026" };

const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
async function page() {
  const ctx = await browser.newContext({
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  return ctx.newPage();
}
const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const text = (p) => p.locator("body").innerText();
const go = (p, path) => p.goto(`${APP}${path}`, { waitUntil: "networkidle", timeout: 90000 });
const alertText = (p) =>
  p
    .getByRole("alert")
    .first()
    .innerText({ timeout: 20000 })
    .catch(() => "");
const path = (p) => new URL(p.url()).pathname;
async function token(p) {
  return p.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token"));
    return k ? JSON.parse(localStorage.getItem(k)) : null;
  });
}
async function signUp(p, mobile, { code } = {}) {
  await go(p, "/auth");
  await p.getByRole("tab", { name: "ساخت حساب" }).click();
  await p.getByLabel("شماره موبایل").fill(mobile);
  await p.getByLabel("رمز عبور", { exact: true }).fill(PW);
  const before = await lastCode(mobile);
  await p.getByRole("button", { name: "دریافت کد تأیید" }).click();
  await p.getByLabel("کد تأیید").waitFor({ timeout: 20000 });
  await p.getByLabel("کد تأیید").fill(code ?? (await waitCode(mobile, before)));
  await p.getByRole("button", { name: "تأیید کد" }).click();
}
async function signIn(p, mobile, pw = PW) {
  await go(p, "/auth");
  await p.getByLabel("شماره موبایل").fill(mobile);
  await p.getByLabel("رمز عبور", { exact: true }).fill(pw);
  await p.getByRole("button", { name: "ورود", exact: true }).click();
}
async function legacySignIn(p, who) {
  await go(p, "/auth/legacy");
  await p.getByLabel("ایمیل حساب قدیمی").fill(who.email);
  await p.getByLabel("رمز عبور", { exact: true }).fill(who.pw);
  await p.getByRole("button", { name: "ورود و انتقال به موبایل" }).click();
  await p.waitForURL("**/auth/verify-mobile", { timeout: 30000 });
}
const authUser = async (mobile) =>
  (
    await q(`select id, phone_confirmed_at from auth.users where phone=$1`, [
      `98${mobile.slice(1)}`,
    ])
  )[0];
const profile = async (id) =>
  (await q(`select phone, phone_verified_at from profiles where user_id=$1`, [id]))[0];

// Seed (local DB only): two approved salons with one specialist each, and two older email accounts.
const users = [];
const admin = (path, body) => gotrue("POST", path, body, SERVICE);
const lu = await admin("/admin/users", { email: L.email, password: L.pw, email_confirm: true });
const l2 = await admin("/admin/users", { email: L2.email, password: L2.pw, email_confirm: true });
users.push(lu.body.id, l2.body.id);
// They existed when 0019 ran: 0019 records such accounts in legacy_accounts (only they may move).
const recordLegacy = (id) =>
  q(
    `insert into legacy_accounts (user_id, email, email_confirmed, providers)
       select u.id, lower(u.email), u.email_confirmed_at is not null,
              coalesce((select array_agg(distinct i.provider) from auth.identities i where i.user_id = u.id), '{}')
         from auth.users u where u.id = $1`,
    [id],
  );
await recordLegacy(lu.body.id);
await recordLegacy(l2.body.id);
const [A] = await q(
  `insert into salons (name, slug, city, status) values ($1, $2, 'تهران', 'approved') returning id, slug`,
  [`E2E الف ${run}`, `e2e-a-${run}`],
);
const [B] = await q(
  `insert into salons (name, slug, city, status) values ($1, $2, 'تبریز', 'approved') returning id, slug`,
  [`E2E ب ${run}`, `e2e-b-${run}`],
);
const [SPA] = await q(
  `insert into specialists (salon_id, name) values ($1, 'متخصص الف') returning id`,
  [A.id],
);
await q(
  `insert into salon_members (salon_id, user_id, role, status) values ($1, $2, 'owner', 'active')`,
  [A.id, lu.body.id],
);

try {
  // 15. The sign-in page offers mobile only.
  const p1 = await page();
  await go(p1, "/auth");
  const authText = await text(p1);
  ok(
    "15 /auth has no email, Google or Lovable sign-in",
    (await p1.locator('input[type="email"]').count()) === 0 &&
      !/ادامه با گوگل|ادامه با Lovable/.test(authText),
  );
  await shot(p1, "01-auth");

  // 2b (setup). A code requested now is checked after it expired (Auth: 60 s), at the end.
  const n2signup = await gotrue("POST", "/signup", { phone: `+98${N2.slice(1)}`, password: PW });
  const n2code = await waitCode(N2);
  const n2asked = Date.now();

  // 1 + 2a. Sign-up: a wrong code is refused, the right one signs in.
  await go(p1, "/auth");
  await p1.getByRole("tab", { name: "ساخت حساب" }).click();
  await p1.getByLabel("شماره موبایل").fill(N1.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]));
  await p1.getByLabel("رمز عبور", { exact: true }).fill(PW);
  await p1.getByRole("button", { name: "دریافت کد تأیید" }).click();
  const n1code = await waitCode(N1);
  const n1sentAt = Date.now();
  await shot(p1, "02-code");
  await p1.getByLabel("کد تأیید").fill(n1code === "000000" ? "111111" : "000000");
  await p1.getByRole("button", { name: "تأیید کد" }).click();
  const wrong = await alertText(p1);
  ok(
    "2a wrong code refused, no session",
    /کد درست نیست/.test(wrong) && path(p1) === "/auth",
    wrong,
  );
  await p1.getByLabel("کد تأیید").fill(n1code);
  await p1.getByRole("button", { name: "تأیید کد" }).click();
  await p1.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  const n1 = await authUser(N1);
  if (n1) users.push(n1.id);
  const n1p = n1 && (await profile(n1.id));
  ok(
    "1 sign-up with the right code opens the panel",
    path(p1) === "/panel" && !!n1?.phone_confirmed_at,
    path(p1),
  );
  ok(
    "1b profile has the mobile, verified from Supabase Auth",
    n1p?.phone === N1 && !!n1p?.phone_verified_at,
    JSON.stringify(n1p ?? {}),
  );
  await shot(p1, "03-panel-after-signup");

  // 3. Duplicate sign-up.
  const p3 = await page();
  await go(p3, "/auth");
  await p3.getByRole("tab", { name: "ساخت حساب" }).click();
  await p3.getByLabel("شماره موبایل").fill(N1);
  await p3.getByLabel("رمز عبور", { exact: true }).fill("Other-pass-2026");
  await p3.getByRole("button", { name: "دریافت کد تأیید" }).click();
  const dup = await alertText(p3);
  ok(
    "3 second sign-up with the same number refused",
    /قبلاً به حسابی وصل شده/.test(dup) &&
      (await q(`select count(*)::int n from auth.users where phone=$1`, [`98${N1.slice(1)}`]))[0]
        .n === 1,
    dup,
  );

  // 4. Sign in with mobile + password.
  await signIn(p3, N1);
  await p3.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  ok("4 sign-in with mobile + password", path(p3) === "/panel");

  // 5. An account whose number was never verified cannot sign in.
  await gotrue("POST", "/signup", { phone: `+98${N3.slice(1)}`, password: PW });
  const n3 = await authUser(N3);
  if (n3) users.push(n3.id);
  const p5 = await page();
  await signIn(p5, N3);
  const unv = await alertText(p5);
  ok(
    "5 unverified number cannot sign in",
    /هنوز تأیید نشده/.test(unv) && path(p5) === "/auth",
    unv,
  );

  // 6. Recovery by code: the old password and every older session stop working.
  const oldSession = await token(p3);
  // One send quota per number (60 s, shared with sign-up): wait it out before asking again.
  const quotaLeft = 61000 - (Date.now() - n1sentAt);
  if (quotaLeft > 0) await new Promise((r) => setTimeout(r, quotaLeft));
  const p6 = await page();
  await go(p6, "/auth/forgot");
  await p6.getByLabel("شماره موبایل").fill(N1);
  const beforeRecovery = await lastCode(N1);
  await p6.getByRole("button", { name: "ارسال کد" }).click();
  await p6.getByLabel("کد تأیید").waitFor({ timeout: 20000 });
  await p6.getByLabel("کد تأیید").fill(await waitCode(N1, beforeRecovery));
  await p6.getByRole("button", { name: "تأیید کد" }).click();
  await p6.getByLabel("رمز جدید", { exact: true }).fill("Recovered-pass-2026");
  await p6.getByLabel("تکرار رمز جدید").fill("Recovered-pass-2026");
  await p6.getByRole("button", { name: "ذخیره رمز جدید" }).click();
  await p6
    .getByText(/همه نشست‌های قبلی بسته شد/)
    .waitFor({ timeout: 20000 })
    .catch(() => {});
  await shot(p6, "04-recovery-done");
  const oldPw = await gotrue("POST", "/token?grant_type=password", {
    phone: `+98${N1.slice(1)}`,
    password: PW,
  });
  const newPw = await gotrue("POST", "/token?grant_type=password", {
    phone: `+98${N1.slice(1)}`,
    password: "Recovered-pass-2026",
  });
  const refresh = await gotrue("POST", "/token?grant_type=refresh_token", {
    refresh_token: oldSession?.refresh_token,
  });
  ok(
    "6 recovery: new password works, old fails, older session revoked",
    oldPw.status === 400 && newPw.status === 200 && refresh.status >= 400,
    `old ${oldPw.status} new ${newPw.status} refresh ${refresh.status}`,
  );

  // 7 + 8. Older email account moves to a verified mobile on the same id; memberships kept.
  const p7 = await page();
  await go(p7, "/panel");
  ok("7a older account is not let into the panel before moving", path(p7) === "/auth");
  await legacySignIn(p7, L);
  await go(p7, "/panel");
  await p7.waitForURL("**/auth/verify-mobile", { timeout: 20000 }).catch(() => {});
  ok("7b signed-in older account is sent to verify a mobile", path(p7) === "/auth/verify-mobile");
  await shot(p7, "05-verify-mobile");
  await p7.getByLabel("شماره موبایل").fill(LM);
  await p7.getByRole("button", { name: "ارسال کد" }).click();
  await p7.getByLabel("کد تأیید").waitFor({ timeout: 20000 });
  await p7.getByLabel("کد تأیید").fill(await waitCode(LM));
  await p7.getByRole("button", { name: "تأیید کد" }).click();
  await p7.getByLabel("رمز عبور", { exact: true }).fill(PW);
  await p7.getByLabel("تکرار رمز عبور").fill(PW);
  await p7.getByRole("button", { name: "ذخیره و ورود به پنل" }).click();
  await p7.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  const moved = await authUser(LM);
  const lmem = await q(`select role, status from salon_members where user_id=$1`, [lu.body.id]);
  ok(
    "7 older account verified its mobile on the same user id",
    moved?.id === lu.body.id && !!moved?.phone_confirmed_at,
    moved?.id,
  );
  ok(
    "8 its owner membership is intact and it signs in by mobile",
    lmem.length === 1 &&
      lmem[0].role === "owner" &&
      lmem[0].status === "active" &&
      path(p7).startsWith("/panel"),
    JSON.stringify(lmem),
  );

  // 9. Another older account cannot take a number verified on someone else.
  const p9 = await page();
  await legacySignIn(p9, L2);
  await p9.getByLabel("شماره موبایل").fill(N1);
  await p9.getByRole("button", { name: "ارسال کد" }).click();
  const steal = await alertText(p9);
  const l2row = (await q(`select phone from auth.users where id=$1`, [l2.body.id]))[0];
  const conflict = await q(
    `select count(*)::int n from admin_audit_log where actor_user_id=$1 and action='mobile_link_conflict'`,
    [l2.body.id],
  );
  ok(
    "9 number of another account refused, nothing moved, conflict audited",
    /قبلاً به حسابی وصل شده/.test(steal) && !l2row?.phone && conflict[0].n === 1,
    steal,
  );

  // N1. The moved account cannot use its email and old password any more (Supabase Auth itself).
  const oldEmail = await gotrue("POST", "/token?grant_type=password", {
    email: L.email,
    password: L.pw,
  });
  const lrow = (await q(`select email from auth.users where id=$1`, [lu.body.id]))[0];
  const lhist = (
    await q(`select email, retired_at from legacy_accounts where user_id=$1`, [lu.body.id])
  )[0];
  const lids = await q(`select provider from auth.identities where user_id=$1`, [lu.body.id]);
  ok(
    "N1 moved account: email + old password get no session from Supabase Auth",
    oldEmail.status === 400 && lrow.email === null && lids.every((r) => r.provider === "phone"),
    `HTTP ${oldEmail.status} identities ${lids.map((r) => r.provider)}`,
  );
  ok("N1b its email is kept as history, same id", lhist?.email === L.email && !!lhist?.retired_at);
  const pN1 = await page();
  await go(pN1, "/auth/legacy");
  await pN1.getByLabel("ایمیل حساب قدیمی").fill(L.email);
  await pN1.getByLabel("رمز عبور", { exact: true }).fill(L.pw);
  await pN1.getByRole("button", { name: "ورود و انتقال به موبایل" }).click();
  const n1msg = await alertText(pN1);
  ok(
    "N1c the move page refuses it and points to the mobile sign-in",
    /با موبایل وارد شوید/.test(n1msg) && path(pN1) === "/auth/legacy",
    n1msg,
  );

  // N3. No new account through email or OAuth: Supabase Auth's Before User Created hook (0019).
  const newEmail = await gotrue("POST", "/signup", {
    email: `new-${run}@local.test`,
    password: "Some-pass-2026",
  });
  ok(
    "N3 email / OAuth sign-up refused by the Auth hook (no account created)",
    newEmail.status === 403 &&
      (
        await q(`select count(*)::int n from auth.users where email=$1`, [`new-${run}@local.test`])
      )[0].n === 0,
    `HTTP ${newEmail.status}`,
  );
  // An account that is not an older one (made later, e.g. with the hook off) cannot move in.
  const NL = { email: `notlegacy-${run}@local.test`, pw: "Notlegacy-pass-2026" };
  const nl = await admin("/admin/users", { email: NL.email, password: NL.pw, email_confirm: true });
  users.push(nl.body.id);
  const pNL = await page();
  await go(pNL, "/auth/legacy");
  await pNL.getByLabel("ایمیل حساب قدیمی").fill(NL.email);
  await pNL.getByLabel("رمز عبور", { exact: true }).fill(NL.pw);
  await pNL.getByRole("button", { name: "ورود و انتقال به موبایل" }).click();
  const nlmsg = await alertText(pNL);
  const nlAudit = await q(
    `select count(*)::int n from admin_audit_log where actor_user_id=$1 and action='legacy_sign_in_refused'`,
    [nl.body.id],
  );
  ok(
    "N3b a non-older account is refused by the server, signed out, audited",
    /ممکن نیست/.test(nlmsg) && !(await token(pNL)) && nlAudit[0].n === 1,
    nlmsg,
  );

  // N4. An older Google account (session as an OAuth redirect delivers it) moves on the same id.
  const GL = { email: `google-${run}@local.test` };
  const gl = await admin("/admin/users", { email: GL.email, email_confirm: true });
  users.push(gl.body.id);
  await q(`update auth.identities set provider='google', provider_id=$2 where user_id=$1`, [
    gl.body.id,
    `g-${run}`,
  ]);
  await recordLegacy(gl.body.id);
  const link = await admin("/admin/generate_link", { type: "magiclink", email: GL.email });
  const gsess = await gotrue("POST", "/verify", {
    type: "magiclink",
    token_hash: link.body.hashed_token,
  });
  const pG = await page();
  await go(
    pG,
    `/auth/verify-mobile#access_token=${gsess.body.access_token}&refresh_token=${gsess.body.refresh_token}&expires_in=3600&token_type=bearer&type=magiclink`,
  );
  await pG.getByLabel("شماره موبایل").waitFor({ timeout: 20000 });
  const GM = mob(8);
  await pG.getByLabel("شماره موبایل").fill(GM);
  await pG.getByRole("button", { name: "ارسال کد" }).click();
  await pG.getByLabel("کد تأیید").waitFor({ timeout: 20000 });
  await pG.getByLabel("کد تأیید").fill(await waitCode(GM));
  await pG.getByRole("button", { name: "تأیید کد" }).click();
  await pG.getByLabel("رمز عبور", { exact: true }).fill(PW);
  await pG.getByLabel("تکرار رمز عبور").fill(PW);
  await pG.getByRole("button", { name: "ذخیره و ورود به پنل" }).click();
  await pG.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  const gm = await authUser(GM);
  const gids = await q(`select provider from auth.identities where user_id=$1`, [gl.body.id]);
  const ghist = (
    await q(`select providers, retired_at from legacy_accounts where user_id=$1`, [gl.body.id])
  )[0];
  const gold = await gotrue("POST", "/token?grant_type=refresh_token", {
    refresh_token: gsess.body.refresh_token,
  });
  ok(
    "N4 older Google account moved on the same id; Google identity off, history kept, old session ended",
    gm?.id === gl.body.id &&
      gids.every((r) => r.provider === "phone") &&
      ghist?.providers.includes("google") &&
      !!ghist?.retired_at &&
      gold.status >= 400 &&
      path(pG).startsWith("/panel"),
    JSON.stringify({ same: gm?.id === gl.body.id, gids, gold: gold.status, at: path(pG) }),
  );

  // 10. Specialist invited by mobile before having an account.
  const pl = p7;
  await go(pl, `/panel/${A.slug}/staff`);
  await pl.getByLabel("موبایل متخصص").fill(P);
  await pl.getByRole("button", { name: "دادن دسترسی" }).click();
  await pl.waitForTimeout(2500);
  const pinv = (
    await q(`select id, user_id, status, phone from salon_members where salon_id=$1 and phone=$2`, [
      A.id,
      P,
    ])
  )[0];
  ok(
    "10a invitation stored for the number, no account yet",
    pinv?.status === "invited" && pinv.user_id === null,
    JSON.stringify(pinv ?? {}),
  );
  const pp = await page();
  await signUp(pp, P);
  await pp.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  const pu = await authUser(P);
  if (pu) users.push(pu.id);
  const linked = (await q(`select user_id from salon_members where id=$1`, [pinv?.id]))[0];
  ok(
    "10b verifying the number links the invitation to the new account",
    linked?.user_id === pu?.id,
  );
  await go(pp, "/panel");
  await shot(pp, "06-invitation");
  // 12. Another account cannot answer that invitation.
  const n1tok = (
    await gotrue("POST", "/token?grant_type=password", {
      phone: `+98${N1.slice(1)}`,
      password: "Recovered-pass-2026",
    })
  ).body.access_token;
  const hijack = await rest("/rpc/respond_to_invitation", n1tok, {
    _member: pinv?.id,
    _accept: true,
  });
  const still = (await q(`select status, user_id from salon_members where id=$1`, [pinv?.id]))[0];
  ok(
    "12 another account cannot accept someone else's invitation",
    hijack.status >= 400 && still.status === "invited",
    `HTTP ${hijack.status}`,
  );
  // 11a. The right number accepts.
  await pp.getByRole("button", { name: "پذیرفتن" }).first().click();
  await pp.waitForTimeout(2500);
  const acc = (await q(`select status from salon_members where id=$1`, [pinv?.id]))[0];
  ok("11a the invited number accepts", acc?.status === "active");

  // 11b. Another invitation (receptionist, by mobile, before an account), declined by its number.
  await go(pl, `/panel/${A.slug}/members`);
  await pl.locator("#invite-phone").fill(Q);
  await pl.locator("#invite-role").selectOption("receptionist");
  await pl.getByRole("button", { name: "فرستادن دعوت" }).click();
  await pl.waitForTimeout(2500);
  const pq = await page();
  await signUp(pq, Q);
  await pq.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  const qu = await authUser(Q);
  if (qu) users.push(qu.id);
  await go(pq, "/panel");
  await pq.getByRole("button", { name: "رد", exact: true }).first().click();
  await pq.waitForTimeout(2500);
  const qrow = (
    await q(`select status, user_id from salon_members where salon_id=$1 and phone=$2`, [A.id, Q])
  )[0];
  ok(
    "11b the invited number declines",
    qrow?.status === "declined" && qrow.user_id === qu?.id,
    JSON.stringify(qrow ?? {}),
  );

  // 13. One account, two salons: the specialist of A also becomes receptionist of B.
  await q(
    `insert into salon_members (salon_id, user_id, role, status) values ($1, $2, 'owner', 'active')`,
    [B.id, n1.id],
  );
  const pn = await page();
  await signIn(pn, N1, "Recovered-pass-2026");
  await pn.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  await go(pn, `/panel/${B.slug}/members`);
  await pn.locator("#invite-phone").fill(P);
  await pn.locator("#invite-role").selectOption("receptionist");
  await pn.getByRole("button", { name: "فرستادن دعوت" }).click();
  await pn.waitForTimeout(2500);
  const pBrow = (
    await q(`select user_id, status from salon_members where salon_id=$1 and phone=$2`, [B.id, P])
  )[0];
  await go(pp, "/panel");
  await pp.getByRole("button", { name: "پذیرفتن" }).first().click();
  await pp.waitForTimeout(2500);
  await go(pp, "/panel");
  const hub = await text(pp);
  const pm = await q(
    `select salon_id, role, status from salon_members where user_id=$1 and status='active'`,
    [pu?.id],
  );
  ok(
    "13 one account keeps memberships in two salons",
    pBrow?.user_id === pu?.id &&
      pm.length === 2 &&
      hub.includes(A.slug ? `E2E الف ${run}` : "") &&
      hub.includes(`E2E ب ${run}`),
    JSON.stringify(pm),
  );
  await shot(pp, "07-two-salons");

  // N7. The verified number cannot be forged or moved through the API (PostgREST, as the user).
  const n1before = await profile(n1.id);
  const forge = await fetch(`${API}/rest/v1/profiles?user_id=eq.${n1.id}`, {
    method: "PATCH",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${n1tok}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ phone: "09120000000" }),
  });
  const forge2 = await fetch(`${API}/rest/v1/profiles?user_id=eq.${n1.id}`, {
    method: "PATCH",
    headers: { apikey: ANON, Authorization: `Bearer ${n1tok}`, "Content-Type": "application/json" },
    body: JSON.stringify({ phone_verified_at: "2020-01-01T00:00:00Z" }),
  });
  const setcfg = await rest("/rpc/set_config", n1tok, {
    setting_name: "salonos.identity_sync",
    new_value: "on",
    is_local: false,
  });
  const n1after = await profile(n1.id);
  ok(
    "N7 user API cannot change the verified number or its date (session settings not reachable)",
    n1after.phone === N1 &&
      n1after.phone_verified_at.toISOString() === n1before.phone_verified_at.toISOString() &&
      setcfg.status >= 400,
    `patch ${forge.status}/${forge2.status} set_config ${setcfg.status} phone ${n1after.phone}`,
  );
  const roleTry = new pg.Client({
    host: "127.0.0.1",
    port: 54329,
    user: "authenticator",
    database: "postgres",
  });
  await roleTry.connect();
  let roleEsc = "allowed";
  try {
    await roleTry.query("set role authenticated");
    await roleTry.query("select set_config('salonos.identity_sync','on',false)");
    await roleTry.query("set role postgres");
  } catch (e) {
    roleEsc = e.code;
  }
  await roleTry.end();
  ok("N7b the API's database login cannot become the owner role", roleEsc === "42501", roleEsc);

  // N8. One send quota per number: sign-up then recovery for the same number must wait.
  const ZM = mob(9);
  const pz = await page();
  await go(pz, "/auth");
  await pz.getByRole("tab", { name: "ساخت حساب" }).click();
  await pz.getByLabel("شماره موبایل").fill(ZM);
  await pz.getByLabel("رمز عبور", { exact: true }).fill(PW);
  await pz.getByRole("button", { name: "دریافت کد تأیید" }).click();
  await pz.getByLabel("کد تأیید").waitFor({ timeout: 20000 });
  const zsent = await fetch(`${HOOK}/count`).then((r) => r.json());
  await go(pz, "/auth/forgot");
  await pz.getByLabel("شماره موبایل").fill(ZM);
  await pz.getByRole("button", { name: "ارسال کد" }).click();
  const zmsg = await alertText(pz);
  const zsent2 = await fetch(`${HOOK}/count`).then((r) => r.json());
  ok(
    "N8 sign-up and recovery share one send quota per number",
    /ثانیه صبر کنید/.test(zmsg) && JSON.stringify(zsent) === JSON.stringify(zsent2),
    zmsg,
  );
  const zu = await authUser(ZM);
  if (zu) users.push(zu.id);
  const keys = await q(`select count(*)::int n from auth_otp_guard where key ~ '^[0-9a-f]{64}$'`);
  const plain = await q(
    `select count(*)::int n from auth_otp_guard where key like '%' || $1 || '%'`,
    [ZM.slice(2)],
  );
  ok("N8b the guard holds HMAC keys only, no numbers", keys[0].n > 0 && plain[0].n === 0);

  // N9. Parallel attempts cannot get past the lock (real Postgres, 10 connections at once).
  const KEY = "e2e-parallel-" + run;
  const clients = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const c = new pg.Client({
        host: "127.0.0.1",
        port: 54329,
        user: "postgres",
        database: "postgres",
      });
      await c.connect();
      await c.query("set role service_role");
      return c;
    }),
  );
  const tries = await Promise.all(
    clients.map((c) =>
      c.query(`select * from public.otp_guard_begin($1)`, [KEY]).then((r) => r.rows[0]),
    ),
  );
  await Promise.all(clients.map((c) => c.end()));
  await q(`delete from auth_otp_guard where key=$1`, [KEY]);
  ok(
    "N9 ten parallel attempts: exactly five allowed, five locked",
    tries.filter((t) => t.locked_seconds === 0).length === 5 &&
      tries.filter((t) => t.locked_seconds > 0).length === 5,
    JSON.stringify(tries.map((t) => (t.locked_seconds === 0 ? t.attempt : "L"))),
  );

  // 14. Central admin: own entry, server check, audited.
  const pa = await page();
  await go(pa, "/admin/login");
  await pa.getByLabel("شماره موبایل").fill(N1);
  await pa.getByLabel("رمز عبور", { exact: true }).fill("Recovered-pass-2026");
  await pa.getByRole("button", { name: "ورود", exact: true }).click();
  const refused = await alertText(pa);
  const refAudit = await q(
    `select count(*)::int n from admin_audit_log where actor_user_id=$1 and action='admin_sign_in_refused'`,
    [n1.id],
  );
  ok(
    "14a non-admin refused at the admin sign-in, signed out, audited",
    /دسترسی مدیر مرکزی ندارد/.test(refused) && refAudit[0].n === 1 && !(await token(pa)),
    refused,
  );
  await go(pn, "/admin");
  await pn.waitForURL("**/admin/login", { timeout: 20000 }).catch(() => {});
  ok(
    "14b non-admin opening /admin is sent to the admin sign-in",
    path(pn) === "/admin/login",
    path(pn),
  );
  await q(`insert into platform_admins (user_id, note) values ($1, 'E2E local')`, [lu.body.id]);
  await go(pa, "/admin/login");
  await pa.getByLabel("شماره موبایل").fill(LM);
  await pa.getByLabel("رمز عبور", { exact: true }).fill(PW);
  await pa.getByRole("button", { name: "ورود", exact: true }).click();
  await pa.waitForURL(/\/admin\/?$/, { timeout: 30000 }).catch(() => {});
  const inAudit = await q(
    `select count(*)::int n from admin_audit_log where actor_user_id=$1 and action='admin_sign_in'`,
    [lu.body.id],
  );
  ok(
    "14c platform admin signs in and is audited",
    /^\/admin\/?$/.test(path(pa)) && inAudit[0].n === 1,
    path(pa),
  );
  await shot(pa, "08-admin");
  // N10. A wrong admin password is audited without the number or the password.
  await go(pa, "/admin/login");
  await pa.getByLabel("شماره موبایل").fill(LM);
  await pa.getByLabel("رمز عبور", { exact: true }).fill("Wrong-pass-1234");
  await pa.getByRole("button", { name: "ورود", exact: true }).click();
  const wrongAdmin = await alertText(pa);
  const failRow = (
    await q(
      `select actor_user_id, detail from admin_audit_log where action='admin_sign_in_failed' and actor_user_id=$1 order by created_at desc limit 1`,
      [lu.body.id],
    )
  )[0];
  ok(
    "N10 wrong admin password: refused and audited (masked number, reason, no secret)",
    /رمز عبور درست نیست/.test(wrongAdmin) &&
      failRow?.detail?.reason === "invalid_credentials" &&
      !JSON.stringify(failRow.detail).includes(LM) &&
      !JSON.stringify(failRow.detail).includes("Wrong-pass") &&
      /\*\*\*/.test(failRow.detail.mobile),
    JSON.stringify(failRow?.detail ?? {}),
  );
  const meta = await rest("/rpc/is_platform_admin", n1tok, {});
  ok(
    "14d admin is decided by the database, not the browser",
    meta.body === false,
    JSON.stringify(meta.body),
  );

  // 2b. The code asked at the start has expired by now.
  const waitLeft = 62000 - (Date.now() - n2asked);
  if (waitLeft > 0) await new Promise((r) => setTimeout(r, waitLeft));
  const expired = await gotrue("POST", "/verify", {
    type: "sms",
    phone: `+98${N2.slice(1)}`,
    token: n2code,
  });
  ok(
    "2b expired code refused by Supabase Auth",
    expired.status === 403 &&
      /expired|invalid/i.test(JSON.stringify(expired.body)) &&
      n2signup.status === 200,
    `HTTP ${expired.status}`,
  );
  const n2 = await authUser(N2);
  if (n2) users.push(n2.id);
} catch (e) {
  ok("script error", false, String(e).slice(0, 400));
} finally {
  await browser.close();
  await q(`delete from salons where id = any($1::uuid[])`, [[A.id, B.id]]);
  await q(`delete from platform_admins where note='E2E local'`);
  for (const id of users.filter(Boolean)) {
    await q(`delete from admin_audit_log where actor_user_id=$1`, [id]);
    await gotrue("DELETE", `/admin/users/${id}`, undefined, SERVICE);
  }
  console.log(
    `SUMMARY ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed`,
  );
  fs.writeFileSync(
    process.env.E2E_OUT ?? "mobile-identity-e2e.json",
    JSON.stringify(results, null, 1),
  );
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
  await db.end();
}
