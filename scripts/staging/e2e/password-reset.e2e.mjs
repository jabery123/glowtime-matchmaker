// Real browser E2E for password recovery against Supabase STAGING. The recovery link comes from the
// Admin API (generate_link) because no inbox can receive Supabase's mail (no custom SMTP on staging).
import { chromium } from "playwright";
import fs from "fs";
import { proxyOpt } from "./proxy.mjs";
import { APP_URL, SUPABASE_URL, ANON_KEY, SERVICE_KEY } from "./config.mjs";
const URL_ = SUPABASE_URL,
  BASE = APP_URL,
  SR = SERVICE_KEY,
  ANON = ANON_KEY;
const admin = (path, opts = {}) =>
  fetch(`${URL_}/auth/v1${path}`, {
    ...opts,
    headers: {
      apikey: SR,
      Authorization: `Bearer ${SR}`,
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const results = [];
const ok = (n, p, i = "") => {
  results.push({ name: n, pass: p, info: i });
  console.log(p ? "PASS" : "FAIL", n, i);
};
const email = `e2e-reset-${Date.now()}@staging.salonos.test`,
  OLD = "Old-pass-2026x",
  NEW = "New-pass-2026y";
const created = await admin("/admin/users", {
  method: "POST",
  body: JSON.stringify({ email, password: OLD, email_confirm: true }),
});
const uid = created.body.id;
ok("R0 test user created on staging", created.status === 200 && !!uid, `status ${created.status}`);
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"], proxy: proxyOpt() });
const ctx = await browser.newContext({ locale: "fa-IR", timezoneId: "Asia/Tehran" });
const p = await ctx.newPage();
try {
  // R1 request from the forgot page
  let resetCall = null;
  p.on("response", (r) => {
    if (r.url().includes("/auth/v1/recover")) resetCall = { status: r.status(), url: r.url() };
  });
  await p.goto(`${BASE}/auth/forgot`, { waitUntil: "networkidle", timeout: 90000 });
  await p.fill("#forgot-email", email);
  await p.getByRole("button", { name: "فرستادن لینک" }).click();
  await p.waitForSelector("[role=status],[role=alert]", { timeout: 30000 });
  const shown = await p.locator("[role=status],[role=alert]").first().innerText();
  ok(
    "R1 forgot page sends the request and shows the neutral (or rate-limit) message",
    !!resetCall &&
      (/لینک تعیین رمز جدید/.test(shown) ||
        (resetCall.status === 429 && /درخواست‌ها زیاد بود/.test(shown))),
    `recover HTTP ${resetCall?.status}; redirect_to=${resetCall ? new URL(resetCall.url).searchParams.get("redirect_to") : "-"}`,
  );
  if (resetCall) {
    const body = await fetch(`${URL_}/auth/v1/recover`, {
      method: "POST",
      headers: { apikey: ANON, "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }).then(
      async (r) => `${r.status} ${JSON.stringify(await r.json().catch(() => ({}))).slice(0, 160)}`,
    );
    ok(
      "R2 Supabase accepts sending the email (direct API call, same request)",
      body.startsWith("200"),
      body,
    );
  }
  // R3 the recovery link (what the email would contain), generated with the same redirect
  const link = await admin("/admin/generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "recovery", email, redirect_to: `${BASE}/auth/reset` }),
  });
  const action = link.body.action_link || link.body.properties?.action_link;
  ok(
    "R3 recovery link generated with redirect to /auth/reset",
    link.status === 200 &&
      !!action &&
      new URL(action).searchParams.get("redirect_to") === `${BASE}/auth/reset`,
    `status ${link.status}`,
  );
  await p.goto(action, { waitUntil: "networkidle", timeout: 90000 });
  await p.waitForTimeout(3000);
  const landed = new URL(p.url());
  ok(
    "R4 link opens the app reset page",
    landed.origin === BASE && landed.pathname === "/auth/reset",
    landed.origin + landed.pathname,
  );
  await p.waitForSelector("#reset-password", { timeout: 20000 }).catch(() => {});
  ok(
    "R5 reset form is ready (recovery session accepted)",
    await p
      .locator("#reset-password")
      .isVisible()
      .catch(() => false),
    (await p.locator("main").innerText()).slice(0, 120).replace(/\n/g, " "),
  );
  // R6 mismatched confirmation is refused
  await p.fill("#reset-password", NEW);
  await p.fill("#reset-confirm", NEW + "z");
  await p.getByRole("button", { name: "ذخیره رمز جدید" }).click();
  await p.waitForTimeout(1500);
  ok(
    "R6 mismatched confirmation refused",
    await p.locator("[role=alert]").isVisible(),
    await p
      .locator("[role=alert]")
      .innerText()
      .catch(() => ""),
  );
  await p.fill("#reset-confirm", NEW);
  await p.getByRole("button", { name: "ذخیره رمز جدید" }).click();
  await p.waitForSelector("text=رمز عبور شما تغییر کرد", { timeout: 30000 }).catch(() => {});
  ok("R7 new password saved", await p.locator("text=رمز عبور شما تغییر کرد").isVisible());
  // R8 sign in with the new password through the app
  await p.getByRole("link", { name: "ورود با رمز جدید" }).click();
  await p.waitForURL("**/auth", { timeout: 20000 });
  await p.fill("input[type=email]", email);
  await p.fill("input[type=password]", NEW);
  await p.getByRole("button", { name: "ورود", exact: true }).last().click();
  await p.waitForURL("**/panel**", { timeout: 30000 }).catch(() => {});
  ok(
    "R8 sign-in with the new password succeeds",
    new URL(p.url()).pathname.startsWith("/panel"),
    new URL(p.url()).pathname,
  );
  // R9 old password no longer works (direct Auth call)
  const old = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: OLD }),
  });
  ok("R9 old password rejected", old.status === 400, `HTTP ${old.status}`);
  // R10 the same link cannot be used again
  const p2 = await (await browser.newContext({ locale: "fa-IR" })).newPage();
  await p2.goto(action, { waitUntil: "networkidle", timeout: 90000 });
  await p2.waitForTimeout(4000);
  const t10 = await p2
    .locator("main")
    .innerText()
    .catch(() => "");
  ok(
    "R10 used link is refused",
    !(await p2
      .locator("#reset-password")
      .isVisible()
      .catch(() => false)) && /معتبر نیست|منقضی/.test(t10),
    t10.slice(0, 80).replace(/\n/g, " "),
  );
  // R11 a normal signed-in session cannot open the reset form without a link
  await p.goto(`${BASE}/auth/reset`, { waitUntil: "networkidle", timeout: 90000 });
  await p.waitForTimeout(3000);
  ok(
    "R11 signed-in session without a link cannot set a password",
    !(await p
      .locator("#reset-password")
      .isVisible()
      .catch(() => false)),
  );
} catch (e) {
  ok("script error", false, String(e).slice(0, 300));
} finally {
  await browser.close();
  const del = uid ? await admin(`/admin/users/${uid}`, { method: "DELETE" }) : { status: "-" };
  console.log("cleanup: test user deleted", del.status);
  console.log(
    `SUMMARY ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed`,
  );
  fs.writeFileSync(
    process.env.E2E_OUT ?? "e2e-password-reset.json",
    JSON.stringify(results, null, 1),
  );
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
}
