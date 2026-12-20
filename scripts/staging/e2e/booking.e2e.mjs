// Real browser E2E for the customer booking flow against Supabase STAGING (hafrlbsrjbusxciaidjb).
// Run: see scripts/staging/e2e/README.md. Needs STAGING_DATABASE_URL to set up and clean test rows.
import { chromium } from "playwright";
import pg from "pg";
import fs from "fs";
import { APP_URL, DATABASE_URL } from "./config.mjs";
import { proxyOpt } from "./proxy.mjs";
const BASE = APP_URL,
  SLUG = "negar",
  SALON = "a0000000-0000-0000-0000-000000000001",
  SP = "d0000000-0000-0000-0000-000000000005";
if (!DATABASE_URL) throw new Error("missing env STAGING_DATABASE_URL");
const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = (s, p = []) => db.query(s, p).then((r) => r.rows);
const results = [];
const ok = (name, pass, info = "") => {
  results.push({ name, pass, info });
  console.log(pass ? "PASS" : "FAIL", name, info);
};
const mins = (t) => {
  const e = t.replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
  const [h, m] = e.split(":").map(Number);
  return h * 60 + m;
};
const fa = (s) => s.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
const DAY1 = "2026-12-28",
  DAY1_LABEL = "دوشنبه ۷ دی",
  DAY2 = "2026-12-29",
  DAY2_LABEL = "سه‌شنبه ۸ دی",
  DAY3 = "2026-12-30",
  DAY3_LABEL = "چهارشنبه ۹ دی";
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"], proxy: proxyOpt() });
browser.on("disconnected", () => console.log("BROWSER DISCONNECTED"));
async function open(tz = "Asia/Tehran") {
  const ctx = await browser.newContext({ locale: "fa-IR", timezoneId: tz });
  const p = await ctx.newPage();
  for (let i = 0; ; i++) {
    try {
      await p.goto(`${BASE}/salon/${SLUG}`, { waitUntil: "networkidle", timeout: 90000 });
      break;
    } catch (e) {
      if (i >= 2) throw e;
      await p.waitForTimeout(2000);
    }
  }
  await p.getByRole("button", { name: /اصلاح ابرو و صورت/ }).click();
  return p;
}
async function day(p, label) {
  await p.getByRole("button", { name: label, exact: true }).click();
  await p.waitForTimeout(3500);
}
async function slots(p) {
  return p.evaluate(() =>
    [...document.querySelectorAll("button")]
      .filter((b) => b.innerText.trim() === "انتخاب این زمان")
      .map((b) => {
        let e = b;
        while (
          e.parentElement &&
          [...e.parentElement.querySelectorAll("button")].filter(
            (x) => x.innerText.trim() === "انتخاب این زمان",
          ).length === 1
        )
          e = e.parentElement;
        const m = e.innerText.match(/([۰-۹]{2}:[۰-۹]{2}) تا/);
        return m ? m[1] : "?";
      }),
  );
}
async function pick(p, time) {
  const idx = (await slots(p)).indexOf(time);
  if (idx < 0) throw new Error("slot not shown " + time);
  await p.getByRole("button", { name: "انتخاب این زمان" }).nth(idx).click();
  await p.waitForTimeout(500);
}
async function fill(p, name, phone) {
  const ins = p.locator("input");
  await ins.nth(0).fill(name);
  await ins.nth(1).fill(phone);
}
const bodyText = (p) => p.locator("body").innerText();
const count = async (d, start) =>
  +(
    await q(
      `select count(*) from bookings b join booking_items bi on bi.booking_id=b.id where b.salon_id=$1 and b.day=$2 and bi.start_min=$3 and b.status<>'cancelled' and bi.is_active`,
      [SALON, d, start],
    )
  )[0].count;
try {
  await q("delete from bookings where customer_name like 'E2E %'");
  // T1 happy path (guest)
  let p = await open();
  await day(p, DAY1_LABEL);
  const s1 = await slots(p);
  ok(
    "T1a free slots shown for the chosen day",
    s1.length > 0 && s1[0] === fa("09:00"),
    s1.join(","),
  );
  await pick(p, fa("09:00"));
  await fill(p, "E2E مهمان یک", "09120000001");
  await p.getByRole("button", { name: "ثبت نوبت" }).click();
  await p.waitForTimeout(5000);
  const t1 = await bodyText(p);
  const code = (t1.match(/کد پیگیری\s+([A-Z0-9]{6})/) || [])[1];
  const row = await q(
    `select b.code,b.day::text d,b.status,b.customer_phone,bi.specialist_id,bi.start_min,bi.end_min from bookings b join booking_items bi on bi.booking_id=b.id where b.customer_name='E2E مهمان یک'`,
  );
  ok(
    "T1b confirmation shown with booking code",
    !!code,
    code || t1.slice(-300).replace(/\n/g, " "),
  );
  ok(
    "T1c booking stored in staging (Tehran day, 09:00-09:30, right specialist)",
    row.length === 1 &&
      row[0].d === DAY1 &&
      row[0].start_min === 540 &&
      row[0].end_min === 570 &&
      row[0].specialist_id === SP &&
      row[0].code === code,
    JSON.stringify(row[0] ?? {}),
  );
  // T2 occupied slot is no longer offered
  const p2 = await open();
  await day(p2, DAY1_LABEL);
  const s2 = await slots(p2);
  ok("T2 occupied 09:00 not offered again", !s2.includes(fa("09:00")), s2.join(","));
  // T3 stale page race: two visitors pick 09:30, second submit must be refused
  const a = await open(),
    bb = await open();
  await day(a, DAY1_LABEL);
  await day(bb, DAY1_LABEL);
  const t3 = (await slots(a))[0];
  if (!(await slots(bb)).includes(t3)) throw new Error("pages differ");
  await pick(a, t3);
  await pick(bb, t3);
  await fill(a, "E2E مسابقه الف", "09120000002");
  await fill(bb, "E2E مسابقه ب", "09120000003");
  await a.getByRole("button", { name: "ثبت نوبت" }).click();
  await a.waitForTimeout(5000);
  await bb.getByRole("button", { name: "ثبت نوبت" }).click();
  await bb.waitForTimeout(5000);
  const tb = await bodyText(bb);
  const c3 = await count(DAY1, mins(t3));
  ok(
    "T3 overlapping booking refused, only one stored",
    c3 === 1,
    `slot=${t3} count=${c3}; second visitor sees: ${(tb.match(/(این زمان[^\n]*|[^\n]*گرفته[^\n]*|[^\n]*خطا[^\n]*|[^\n]*دوباره[^\n]*)/) || [""])[0]}`,
  );
  // T4 double click submit
  const d = await open();
  await day(d, DAY1_LABEL);
  await pick(d, (await slots(d))[0]);
  await fill(d, "E2E دوبار", "09120000004");
  const btn = d.getByRole("button", { name: "ثبت نوبت" });
  await btn.evaluate((b) => {
    b.click();
    b.click();
    b.click();
  });
  await d.waitForTimeout(6000);
  const c4 = +(await q("select count(*) from bookings where customer_name='E2E دوبار'"))[0].count;
  ok("T4 double submit creates a single booking", c4 === 1, `count=${c4}`);
  for (const c of browser.contexts()) await c.close();
  // T5 specialist leave: whole day off -> no slots; stale page submit refused
  const st = await open();
  await day(st, DAY2_LABEL);
  await pick(st, fa("09:00"));
  await fill(st, "E2E مرخصی", "09120000005");
  await q(
    `insert into time_off(salon_id,specialist_id,day,start_min,end_min,reason) values($1,$2,$3,0,1440,'E2E')`,
    [SALON, SP, DAY2],
  );
  const lv = await open();
  await day(lv, DAY2_LABEL);
  const s5 = await slots(lv);
  ok("T5a no slots on the specialist's leave day", s5.length === 0, s5.join(","));
  await st.getByRole("button", { name: "ثبت نوبت" }).click();
  await st.waitForTimeout(5000);
  ok(
    "T5b booking during leave refused by the server (stale page)",
    (await count(DAY2, 540)) === 0,
    ((await bodyText(st)).match(/[^\n]*(گرفته|نشد|ممکن نیست|زمان دیگری)[^\n]*/) || [""])[0],
  );
  // T6 salon holiday
  const sc = await open();
  await day(sc, DAY3_LABEL);
  await pick(sc, fa("09:00"));
  await fill(sc, "E2E تعطیل", "09120000006");
  await q(
    `insert into salon_closures(salon_id,start_day,end_day,start_min,end_min,reason) values($1,$2,$2,0,1440,'E2E')`,
    [SALON, DAY3],
  );
  const cl = await open();
  await day(cl, DAY3_LABEL);
  const s6 = await slots(cl);
  ok("T6a no slots on a salon holiday", s6.length === 0, s6.join(","));
  await sc.getByRole("button", { name: "ثبت نوبت" }).click();
  await sc.waitForTimeout(5000);
  ok(
    "T6b booking on a salon holiday refused by the server (stale page)",
    (await count(DAY3, 540)) === 0,
    ((await bodyText(sc)).match(/[^\n]*(گرفته|نشد|ممکن نیست|زمان دیگری)[^\n]*/) || [""])[0],
  );
  // T7 salon operating hours: Monday 13:00-15:00 only
  await q(`insert into salon_hours(salon_id,weekday,start_min,end_min) values($1,1,780,900)`, [
    SALON,
  ]);
  await q(`update salons set operating_hours_enabled=true where id=$1`, [SALON]);
  const oh = await open();
  await day(oh, DAY1_LABEL);
  const s7 = await slots(oh);
  const inHours = s7.length > 0 && s7.every((t) => t >= fa("13:00") && t < fa("15:00"));
  ok("T7 only slots inside salon hours (13:00-15:00) offered", inHours, s7.join(","));
  await q(`update salons set operating_hours_enabled=false where id=$1`, [SALON]);
  await q(
    `delete from salon_hours where salon_id=$1 and weekday=1 and start_min=780 and end_min=900`,
    [SALON],
  );
  // T8 network failure on submit
  const nf = await open();
  await day(nf, DAY1_LABEL);
  await pick(nf, (await slots(nf))[0]);
  await fill(nf, "E2E شبکه", "09120000007");
  await nf.route("**/_serverFn/**", (r) =>
    r.request().method() === "POST" ? r.abort("internetdisconnected") : r.continue(),
  );
  await nf.getByRole("button", { name: "ثبت نوبت" }).click();
  await nf.waitForTimeout(4000);
  const t8 = await bodyText(nf);
  const c8 = +(await q("select count(*) from bookings where customer_name='E2E شبکه'"))[0].count;
  const errShown = /(نشد|خطا|دوباره|اتصال)/.test(t8.slice(-2500));
  const noCode = !/کد پیگیری/.test(t8);
  ok(
    "T8 network failure shows an error, no false confirmation, nothing stored",
    errShown && noCode && c8 === 0,
    (t8.match(/[^\n]*(نشد|خطا|دوباره|اتصال)[^\n]*/) || [""])[0],
  );
  await nf.unroute("**/_serverFn/**");
  await nf.getByRole("button", { name: "ثبت نوبت" }).click();
  await nf.waitForTimeout(5000);
  ok(
    "T8b retry after the network returns succeeds",
    +(await q("select count(*) from bookings where customer_name='E2E شبکه'"))[0].count === 1,
  );
  for (const c of browser.contexts()) await c.close();
  // T9 browser in another time zone sees Tehran times and books on the Tehran day
  const la = await open("America/Los_Angeles");
  await day(la, DAY1_LABEL);
  const s9 = await slots(la);
  const th = await open();
  await day(th, DAY1_LABEL);
  const sT = await slots(th);
  ok(
    "T9a visitor in Los Angeles sees the same Tehran slots",
    s9.length > 0 && s9.join() === sT.join(),
    `LA=${s9.slice(0, 4)} Tehran=${sT.slice(0, 4)}`,
  );
  const t9 = s9[0];
  await pick(la, t9);
  await fill(la, "E2E لس‌آنجلس", "09120000008");
  await la.getByRole("button", { name: "ثبت نوبت" }).click();
  await la.waitForTimeout(5000);
  const r9 = await q(
    `select b.day::text d, bi.start_min from bookings b join booking_items bi on bi.booking_id=b.id where b.customer_name='E2E لس‌آنجلس'`,
  );
  ok(
    "T9b stored on the Tehran day at the Tehran time shown",
    r9.length === 1 && r9[0].d === DAY1 && r9[0].start_min === mins(t9),
    JSON.stringify(r9[0] ?? {}),
  );
  // T10 invalid input
  const iv = await open();
  await day(iv, DAY1_LABEL);
  await pick(iv, (await slots(iv))[0]);
  await fill(iv, "E2E بد", "12345");
  await iv.getByRole("button", { name: "ثبت نوبت" }).click();
  await iv.waitForTimeout(3000);
  ok(
    "T10 invalid mobile is refused",
    +(await q("select count(*) from bookings where customer_name='E2E بد'"))[0].count === 0,
    ((await bodyText(iv)).match(/[^\n]*موبایل[^\n]*/g) || []).slice(-1)[0],
  );
} catch (e) {
  ok("script error", false, String(e).slice(0, 300));
} finally {
  await q("delete from time_off where reason='E2E' and salon_id=$1", [SALON]);
  await q("delete from salon_closures where reason='E2E' and salon_id=$1", [SALON]);
  await q(`update salons set operating_hours_enabled=false where id=$1`, [SALON]);
  await q(`delete from salon_hours where salon_id=$1 and start_min=780 and end_min=900`, [SALON]);
  const left = await q("select count(*) from bookings where customer_name like 'E2E %'");
  await q("delete from bookings where customer_name like 'E2E %'");
  console.log(
    "cleanup: removed",
    left[0].count,
    "E2E bookings; leftover",
    (await q("select count(*) from bookings where customer_name like 'E2E %'"))[0].count,
  );
  console.log(
    `SUMMARY ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed`,
  );
  fs.writeFileSync(process.env.E2E_OUT ?? "e2e-booking.json", JSON.stringify(results, null, 1));
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
  await browser.close();
  await db.end();
}
