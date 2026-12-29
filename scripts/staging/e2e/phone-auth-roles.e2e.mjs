// Real Chromium against Supabase STAGING: mobile + password accounts, role workspaces and access.
// Needs the staging Auth settings "phone provider on, confirm phone off" (see README) and the same
// env as the other checks (STAGING_DATABASE_URL for setup / cleanup of test-owned rows only).
// SHOTS=<dir> also saves mobile screenshots of the new screens.
import { chromium } from "playwright";
import pg from "pg";
import fs from "fs";
import { APP_URL, DATABASE_URL, SUPABASE_URL, SERVICE_KEY } from "./config.mjs";
import { proxyOpt } from "./proxy.mjs";

const BASE = APP_URL;
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
if (!DATABASE_URL) throw new Error("missing env STAGING_DATABASE_URL");
const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = (s, p = []) => db.query(s, p).then((r) => r.rows);
const admin = (path, opts = {}) =>
  fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    ...opts,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
    },
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

const results = [];
const ok = (name, pass, info = "") => {
  results.push({ name, pass, info });
  console.log(pass ? "PASS" : "FAIL", name, info);
};
const run = Date.now() % 100000;
const mob = (n) => `0912${String(run).padStart(5, "0")}${String(n).padStart(2, "0")}`;
const C = { name: "E2E مشتری", phone: mob(1), pw: "Cust-pass-2026" };
const O = { name: "E2E مالک", phone: mob(2), pw: "Owner-pass-2026" };
const L = {
  email: `e2e-legacy-${run}@staging.salonos.test`,
  pw: "Legacy-pass-2026",
  phone: mob(3),
};
const SALON = `E2E سالن ${run}`;
const thiefEmail = `e2e-thief-${run}@staging.salonos.test`;
const users = [];
let salonId = null; // exact test-owned salon only; never sweep other E2E data

const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"], proxy: proxyOpt() });
async function page() {
  const ctx = await browser.newContext({
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  return ctx.newPage();
}
const shot = async (p, name) =>
  SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const text = (p) => p.locator("body").innerText();
async function go(p, path) {
  for (let i = 0; ; i++) {
    try {
      await p.goto(`${BASE}${path}`, { waitUntil: "networkidle", timeout: 90000 });
      return;
    } catch (e) {
      if (i >= 2) throw e;
    }
  }
}
async function phoneAuth(p, mode, u) {
  await go(p, "/auth");
  if (mode === "signUp") {
    // Registration is intentionally mobile + password only. Name is collected in the panel.
    await p.getByRole("tab", { name: "ساخت حساب" }).click();
  }
  await p.getByLabel("شماره موبایل").fill(u.phone);
  await p.getByLabel("رمز عبور", { exact: true }).fill(u.pw);
  await p
    .getByRole("button", { name: mode === "signUp" ? "ساخت حساب و ورود" : "ورود", exact: true })
    .click();
}
async function signOut(p) {
  await p.context().clearCookies();
  await p.evaluate(() => localStorage.clear());
}
const authUser = async (phone) =>
  (
    await q(`select id, phone, phone_confirmed_at from auth.users where phone = $1`, [
      `98${phone.slice(1)}`,
    ])
  )[0];

try {
  // 1. customer signs up with mobile + password and lands in the panel at once
  const p = await page();
  await go(p, "/auth");
  await shot(p, "01-auth");
  await phoneAuth(p, "signUp", C);
  await p.waitForURL("**/panel**", { timeout: 30000 });
  await p.waitForSelector("text=نوبت‌های من", { timeout: 30000 });
  const cu = await authUser(C.phone);
  if (cu) users.push(cu.id);
  let prof =
    cu &&
    (
      await q(`select full_name, phone, phone_verified_at from profiles where user_id=$1`, [cu.id])
    )[0];
  ok(
    "1 mobile sign-up creates the account and opens the panel",
    !!cu && new URL(p.url()).pathname === "/panel",
  );
  ok(
    "1b sign-up does not require a name or create role details prematurely",
    !!cu &&
      (!prof ||
        (prof.full_name === "" && prof.phone === null && prof.phone_verified_at === null)),
    JSON.stringify(prof ?? {}),
  );
  ok(
    "1c panel asks for profile completion and shows the sign-in mobile as unverified",
    (await text(p)).includes("پروفایل را کامل کنید") &&
      (await text(p)).includes("موبایل تأییدنشده") &&
      (await p.getByLabel("شماره موبایل خودتان").inputValue()) === C.phone,
  );
  await p.getByLabel("نام و نام خانوادگی").fill(C.name);
  await p.getByRole("button", { name: "ذخیره و ادامه" }).click();
  await p.waitForSelector("text=پروفایل ذخیره شد", { timeout: 20000 });
  prof = (await q(
    `select full_name, phone, phone_verified_at from profiles where user_id=$1`,
    [cu.id],
  ))[0];
  ok(
    "1d profile completion saves name and mobile without marking it verified",
    prof?.full_name === C.name && prof?.phone === C.phone && prof?.phone_verified_at === null,
    JSON.stringify(prof ?? {}),
  );
  await shot(p, "02-hub-customer");

  // 2. sign in again with mobile + password (Persian digits)
  await signOut(p);
  await phoneAuth(p, "signIn", { ...C, phone: C.phone.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]) });
  await p.waitForURL("**/panel**", { timeout: 30000 });
  ok(
    "2 sign in again with mobile + password (Persian digits)",
    new URL(p.url()).pathname === "/panel",
  );

  // 3. duplicate number and wrong password
  await signOut(p);
  await phoneAuth(p, "signUp", { ...C, name: "E2E تکراری" });
  const dup = await p
    .getByRole("alert")
    .innerText({ timeout: 20000 })
    .catch(() => "");
  ok("3a second sign-up with the same number refused", /قبلاً حساب/.test(dup), dup);
  await phoneAuth(p, "signIn", { ...C, pw: "Wrong-pass-0000" });
  const wrong = await p
    .getByRole("alert")
    .innerText({ timeout: 20000 })
    .catch(() => "");
  ok("3b wrong password refused", /رمز عبور درست نیست/.test(wrong), wrong);
  ok(
    "3c still exactly one account for the number",
    (await q(`select count(*)::int n from auth.users where phone=$1`, [`98${C.phone.slice(1)}`]))[0]
      .n === 1,
  );

  // 4a change password from the account (mobile account), then sign in with the new one
  await phoneAuth(p, "signIn", C);
  await p.waitForURL("**/panel**", { timeout: 30000 });
  await p.getByLabel("رمز فعلی").fill(C.pw);
  await p.getByLabel("رمز جدید", { exact: true }).fill("Cust-new-2026");
  await p.getByLabel("تکرار رمز جدید").fill("Cust-new-2026");
  await p.getByRole("button", { name: "تغییر رمز" }).click();
  await p.waitForSelector("text=رمز عبور تغییر کرد", { timeout: 30000 }).catch(() => {});
  ok("4a mobile account changes its password", (await text(p)).includes("رمز عبور تغییر کرد"));
  C.pw = "Cust-new-2026";
  await signOut(p);
  await phoneAuth(p, "signIn", C);
  await p.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  ok("4b sign in with the new password", new URL(p.url()).pathname === "/panel");

  // 5. owner signs up and registers a salon
  const po = await page();
  await phoneAuth(po, "signUp", O);
  await po.waitForURL("**/panel**", { timeout: 30000 });
  const ou = await authUser(O.phone);
  if (ou) users.push(ou.id);
  await go(po, "/panel/register");
  const inputs = po.locator("form input");
  await inputs.nth(0).fill(SALON);
  await inputs.nth(1).fill("تهران");
  await inputs.nth(2).fill(O.name);
  await inputs.nth(3).fill(O.phone);
  await po.locator("form button[type=submit]").click();
  await po.waitForURL("**/onboarding**", { timeout: 30000 }).catch(() => {});
  const salon = (await q(`select id, slug, status from salons where name=$1`, [SALON]))[0];
  if (salon?.id) salonId = salon.id;
  ok(
    "5 owner (mobile account) registers a salon",
    !!salon && salon.status === "draft",
    JSON.stringify(salon ?? {}),
  );

  // 6. not public before platform approval
  const anon = await page();
  await go(anon, `/salon/${salon?.slug}`);
  ok("6a draft salon page is not public", (await text(anon)).includes("این سالن پیدا نشد"));
  await go(anon, "/");
  ok("6b draft salon is not in the public list", !(await text(anon)).includes(SALON));
  const book = await fetch(`${SUPABASE_URL}/rest/v1/rpc/create_booking`, {
    method: "POST",
    headers: { apikey: process.env.STAGING_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_salon: salon?.id,
      p_day: "2027-01-10",
      p_name: "E2E",
      p_phone: "09120000000",
      p_items: [],
    }),
  });
  ok(
    "6c booking a draft salon through the API is refused",
    book.status >= 400,
    `HTTP ${book.status}`,
  );

  // 7. profile completion for an account without a profile (legacy email account)
  const lu = await admin("/admin/users", {
    method: "POST",
    body: JSON.stringify({ email: L.email, password: L.pw, email_confirm: true }),
  });
  if (lu.body.id) users.push(lu.body.id);
  const pl = await page();
  await go(pl, "/auth");
  await pl.locator("details summary").click();
  await pl.getByPlaceholder("ایمیل").fill(L.email);
  await pl.locator("#email-password").fill(L.pw);
  await pl.getByRole("button", { name: "ورود با ایمیل" }).click();
  await pl.waitForURL("**/panel**", { timeout: 30000 });
  await pl.waitForSelector("text=پروفایل را کامل کنید", { timeout: 20000 }).catch(() => {});
  ok(
    "7a legacy email account signs in; hub asks to complete the profile",
    (await text(pl)).includes("پروفایل را کامل کنید"),
  );
  await shot(pl, "03-hub-profile-steps");
  await pl.getByLabel("نام و نام خانوادگی").fill("E2E قدیمی");
  await pl.getByLabel("شماره موبایل خودتان").fill(L.phone);
  await pl.getByRole("button", { name: "ذخیره و ادامه" }).click();
  await pl.waitForSelector("text=پروفایل ذخیره شد", { timeout: 20000 }).catch(() => {});
  const lp = (await q(`select full_name, phone from profiles where user_id=$1`, [lu.body.id]))[0];
  ok(
    "7b profile completed",
    lp?.full_name === "E2E قدیمی" && lp?.phone === L.phone,
    JSON.stringify(lp ?? {}),
  );

  // 9. owner invites the legacy account as receptionist (email invite, exists today); it accepts
  await go(po, `/panel/${salon.slug}/members`);
  await po.locator("#invite-email").fill(L.email);
  await po.locator("#invite-role").selectOption("receptionist");
  await po.getByRole("button", { name: "فرستادن دعوت" }).click();
  await po.waitForTimeout(3000);
  await go(pl, "/panel");
  await pl.getByRole("button", { name: "پذیرفتن" }).click();
  await pl.waitForSelector("text=دعوت پذیرفته شد", { timeout: 20000 }).catch(() => {});
  const lm = (
    await q(`select role, status from salon_members where salon_id=$1 and user_id=$2`, [
      salon.id,
      lu.body.id,
    ])
  )[0];
  ok(
    "9a receptionist invitation accepted, membership by account id",
    lm?.role === "receptionist" && lm?.status === "active",
    JSON.stringify(lm ?? {}),
  );
  await go(pl, "/panel");
  ok("9b hub shows the receptionist workspace", (await text(pl)).includes("منشی"));
  await shot(pl, "04-hub-receptionist");
  await go(pl, `/panel/${salon.slug}/bookings`);
  ok(
    "9c receptionist opens the salon bookings page (front desk)",
    (await text(pl)).includes("نوبت‌های سالن"),
  );
  await go(pl, `/panel/${salon.slug}`);
  ok("9d receptionist cannot open salon settings", (await text(pl)).includes("دسترسی ندارید"));
  await go(pl, `/panel/${salon.slug}/members`);
  ok("9e receptionist cannot open members", (await text(pl)).includes("دسترسی ندارید"));

  // 11. cross-salon: the owner cannot open another salon
  await go(po, "/panel/negar");
  ok("11a owner cannot open another salon's settings", (await text(po)).includes("دسترسی ندارید"));
  await go(po, "/panel/negar/bookings");
  ok("11b owner cannot open another salon's bookings", (await text(po)).includes("دسترسی ندارید"));

  // 10. one account, several roles: the owner also books as a customer and is a platform admin
  await q(`insert into platform_admins (user_id, note) values ($1, 'E2E test-owned')`, [ou.id]);
  await go(po, "/panel");
  const hub = await text(po);
  ok(
    "10a hub shows owner workspace, customer area and platform admin",
    hub.includes(SALON) && hub.includes("نوبت‌های من") && hub.includes("مدیریت پلتفرم"),
  );
  await shot(po, "05-hub-owner-admin");
  await po.getByRole("button", { name: "تغییر محیط کار" }).click();
  const menu = await po
    .getByRole("menu")
    .innerText()
    .catch(() => "");
  ok(
    "10b workspace switcher lists every role",
    menu.includes(SALON) && menu.includes("مدیر پلتفرم") && menu.includes("مشتری"),
    menu.replace(/\n/g, " | "),
  );
  await shot(po, "06-switcher");
  await po.keyboard.press("Escape");
  await signOut(po);
  await phoneAuth(po, "signIn", O);
  await po.waitForURL("**/panel**", { timeout: 30000 });
  ok("10c with two work places, sign-in shows the hub", new URL(po.url()).pathname === "/panel");
  await signOut(pl);
  // single work place: sign-in lands in it (receptionist, by email)
  await go(pl, "/auth");
  await pl.locator("details summary").click();
  await pl.getByPlaceholder("ایمیل").fill(L.email);
  await pl.locator("#email-password").fill(L.pw);
  await pl.getByRole("button", { name: "ورود با ایمیل" }).click();
  await pl.waitForURL("**/bookings**", { timeout: 30000 }).catch(() => {});
  ok(
    "10d with one work place, sign-in lands in it (receptionist -> bookings)",
    new URL(pl.url()).pathname === `/panel/${salon.slug}/bookings`,
    new URL(pl.url()).pathname,
  );

  // 4c admin temporary password for a mobile account
  await go(po, "/admin");
  await po.getByLabel("موبایل حساب").fill(C.phone);
  await po.getByRole("button", { name: "ساخت رمز موقت" }).click();
  const temp = await po
    .locator("[role=status] .font-mono")
    .innerText({ timeout: 20000 })
    .catch(() => "");
  ok("4c platform admin creates a temporary password", /^[A-Za-z0-9]{12}$/.test(temp));
  await signOut(p);
  await phoneAuth(p, "signIn", { ...C, pw: temp });
  await p.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  ok("4d sign in with the temporary password", new URL(p.url()).pathname === "/panel");
  const audit = await q(
    `select count(*)::int n from admin_audit_log where actor_user_id=$1 and action='temporary_password'`,
    [ou.id],
  );
  ok("4e temporary password written to the admin log", audit[0].n === 1);

  // 12. legacy account adds a sign-in mobile, then signs in with it and keeps its role
  await go(pl, "/panel");
  await pl.getByLabel("موبایل برای ورود").fill(L.phone);
  await pl.getByRole("button", { name: "افزودن موبایل" }).click();
  await pl.waitForSelector("text=موبایل به حساب اضافه شد", { timeout: 20000 }).catch(() => {});
  const la = (await q(`select phone, email from auth.users where id=$1`, [lu.body.id]))[0];
  ok(
    "12a legacy account adds a sign-in mobile (same account)",
    la?.phone === `98${L.phone.slice(1)}` && la?.email === L.email,
  );
  await go(po, "/panel");
  await po
    .getByLabel("موبایل برای ورود")
    .fill(C.phone)
    .catch(() => {});
  await signOut(pl);
  await phoneAuth(pl, "signIn", { phone: L.phone, pw: L.pw });
  await pl.waitForURL("**/bookings**", { timeout: 30000 }).catch(() => {});
  ok(
    "12b signs in with the added mobile and keeps the receptionist role",
    new URL(pl.url()).pathname === `/panel/${salon.slug}/bookings`,
    new URL(pl.url()).pathname,
  );
  const steal = await (async () => {
    const tmp = await admin("/admin/users", {
      method: "POST",
      body: JSON.stringify({
        email: thiefEmail,
        password: "Thief-pass-2026",
        email_confirm: true,
      }),
    });
    if (tmp.body.id) users.push(tmp.body.id);
    const tp = await page();
    await go(tp, "/auth");
    await tp.locator("details summary").click();
    await tp.getByPlaceholder("ایمیل").fill(thiefEmail);
    await tp.locator("#email-password").fill("Thief-pass-2026");
    await tp.getByRole("button", { name: "ورود با ایمیل" }).click();
    await tp.waitForURL("**/panel**", { timeout: 30000 });
    await tp.getByLabel("موبایل برای ورود").fill(C.phone);
    await tp.getByRole("button", { name: "افزودن موبایل" }).click();
    const t = await tp
      .waitForSelector("text=حساب دیگری ثبت شده", { timeout: 20000 })
      .then(() => "حساب دیگری ثبت شده")
      .catch(async () => text(tp));
    const row = (await q(`select phone from auth.users where id=$1`, [tmp.body.id]))[0];
    return { shown: t.includes("حساب دیگری ثبت شده"), phone: row?.phone };
  })();
  ok(
    "12c a number that already signs in elsewhere cannot be added to another account",
    steal.shown && !steal.phone,
    JSON.stringify(steal),
  );

  // 8. invite by mobile (migration 0018 is expected on this Staging project)
  await go(po, `/panel/${salon.slug}/members`);
  await po.locator("#invite-email").fill(C.phone);
  await po.locator("#invite-role").selectOption("receptionist");
  await po.getByRole("button", { name: "فرستادن دعوت" }).click();
  await po.waitForTimeout(4000);
  const cm = await q(`select status from salon_members where salon_id=$1 and user_id=$2`, [
    salon.id,
    cu.id,
  ]);
  const has0018 =
    (await q(`select count(*)::int n from pg_proc where proname='invite_member_user'`))[0].n > 0;
  if (has0018) ok("8 invite by mobile reaches the mobile account", cm[0]?.status === "invited");
  else
    ok(
      "8 [needs 0018] without 0018 the mobile invite is refused and nothing is written",
      cm.length === 0,
      "BLOCKED until 0018 is applied",
    );
} catch (e) {
  ok("script error", false, String(e).slice(0, 300));
} finally {
  await browser.close();
  // Recover exact run-owned records even if the browser failed before recording an id.
  const discovered = await q(
    `select id from auth.users where phone = any($1::text[]) or email = any($2::text[])`,
    [
      [C.phone, O.phone, L.phone].map((value) => `98${value.slice(1)}`),
      [L.email, thiefEmail],
    ],
  );
  const ownedUsers = [...new Set([...users, ...discovered.map((row) => row.id)])];
  const discoveredSalons = ownedUsers.length
    ? await q(`select id from salons where name=$1 and created_by = any($2::uuid[])`, [SALON, ownedUsers])
    : [];
  const ownedSalons = [...new Set([salonId, ...discoveredSalons.map((row) => row.id)].filter(Boolean))];
  const removedSalons = [];
  for (const id of ownedSalons) {
    removedSalons.push(...await q(`delete from salons where id=$1 and name=$2 returning id`, [id, SALON]));
  }
  if (ownedUsers.length) {
    await q(
      `delete from platform_admins where user_id = any($1::uuid[]) and note='E2E test-owned'`,
      [ownedUsers],
    );
    await q(`delete from admin_audit_log where actor_user_id = any($1::uuid[])`, [ownedUsers]);
  }
  for (const id of ownedUsers) await admin(`/admin/users/${id}`, { method: "DELETE" });
  const left = await q(
    `select count(*)::int n from auth.users where phone = any($1::text[]) or email = any($2::text[])`,
    [
      [C.phone, O.phone, L.phone].map((value) => `98${value.slice(1)}`),
      [L.email, thiefEmail],
    ],
  );
  console.log(
    `cleanup: ${removedSalons.length} exact test-owned salon, ${ownedUsers.length} users removed; leftover users ${left[0].n}`,
  );
  console.log(
    `SUMMARY ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed`,
  );
  fs.writeFileSync(
    process.env.E2E_OUT ?? "e2e-phone-auth-roles.json",
    JSON.stringify(results, null, 1),
  );
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
  await db.end();
}
