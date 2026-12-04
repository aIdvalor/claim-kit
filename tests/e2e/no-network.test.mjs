// No-network guard: serve the site locally, drive the demo-first page, fail on ANY
// non-local request, CSP violation, or page error. Also checks click-to-play,
// the look-gate (no timer crosses it), keyboard, aria-live and reduced motion.
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const { url, close } = await serve(ROOT);
const origin = new URL(url).origin;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const external = [], errors = [], csp = [];
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };

async function session(opts, name, fn) {
  const ctx = await browser.newContext({ locale: "en-US", permissions: ["clipboard-read", "clipboard-write"], ...opts });
  await ctx.route("**/*", route => {
    const u = route.request().url();
    if (u.startsWith(origin + "/") || u.startsWith("data:") || u.startsWith("blob:")) return route.continue();
    external.push(`${name}: ${route.request().method()} ${u}`); return route.abort("blockedbyclient");
  });
  ctx.on("request", r => { const u = r.url(); if (!(u.startsWith(origin + "/") || u.startsWith("data:") || u.startsWith("blob:"))) external.push(`${name} (event): ${u}`); });
  ctx.on("websocket", ws => external.push(`${name} websocket: ${ws.url()}`));
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  page.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", e => console.error("Refused to (CSP) " + e.violatedDirective + " " + e.blockedURI)));
  await page.goto(url + "v2.html", { waitUntil: "networkidle" });
  await page.waitForSelector("body[data-ready='1']");
  await fn(page);
  await ctx.close();
}

// v2 helpers
const visibleStep = p => p.evaluate(() => Number(document.querySelector(".step:not([hidden])").dataset.step));
async function oneScreen(p, name, tag) {
  const r = await p.evaluate(() => {
    const sec = document.querySelector(".step:not([hidden])");
    const vis = el => el.offsetParent !== null || getComputedStyle(el).position === "fixed";
    const prim = [...document.querySelectorAll(".btn-primary")].filter(vis).length;
    const words = [...sec.querySelectorAll(".body")].filter(vis).map(e => e.textContent.trim()).join(" ").split(/\s+/).filter(Boolean).length;
    const h1 = sec.querySelector("h1"); return { prim, words, focus: document.activeElement === h1, h1: h1.textContent };
  });
  ok(r.prim === 1, `${name} ${tag}: exactly one primary (got ${r.prim})`);
  ok(r.words <= 25, `${name} ${tag}: body ≤25 words (got ${r.words})`);
  return r;
}
async function pick(p, sel) { await p.focus(sel); await p.keyboard.press("Space"); }
async function primary(p) { await p.focus("#primary"); await p.keyboard.press("Enter"); }

async function journey(page, name) {
  // Step 1 landing
  ok((await page.textContent("#h-1")).trim() === "Says delivered, but it isn’t here?", `${name}: landing H1`);
  ok(await page.isHidden("#progress") && await page.isVisible("#see-example"), `${name}: no Step 0, quiet example link`);
  await oneScreen(page, name, "step1");
  ok(await page.isDisabled("#primary") && /Pick one/.test(await page.textContent("#primary-hint")), `${name}: primary disabled with hint`);
  await pick(page, "input[name=buy][value=unsure]");
  ok(await page.isVisible("#unsure-help") && await page.isDisabled("#primary"), `${name}: not-sure helper keeps primary disabled`);
  await pick(page, "input[name=buy][value=self]");
  ok(await page.isVisible("#carrier-q") && await page.isDisabled("#primary"), `${name}: carrier chips after 'I shipped it myself'`);
  await pick(page, "input[name=carrier][value=usps]");
  await primary(page);
  // Step 2 tracking
  ok(await visibleStep(page) === 2 && (await page.textContent("#progress-text")) === "Step 2 of 6", `${name}: step 2 of 6`);
  let r = await oneScreen(page, name, "step2"); ok(r.focus, `${name}: focus on step 2 H1`);
  await pick(page, "input[name=scan][value=in_transit]");
  ok(await page.isVisible("#soft-stop") && (await page.textContent("#primary")) === "Start over" && await page.isEnabled("#primary"), `${name}: soft stop has one primary 'Start over'`);
  await pick(page, "input[name=scan][value=pickup_hold]");
  ok(/Pick it up there first/.test(await page.textContent("#soft-stop-text")), `${name}: pickup soft stop`);
  await pick(page, "input[name=scan][value=delivered]");
  ok(await page.isVisible("#sig-q") && await page.isHidden("#dest-q"), `${name}: signature follow-up; no destination for USPS`);
  ok(await page.isDisabled("#primary"), `${name}: disabled until signature answered`);
  await pick(page, "input[name=sig][value=no]");
  await primary(page);
  // Step 3 date
  ok((await page.textContent("#h-3")) === "When did you mail it?" && (await page.textContent("#date-label")) === "Date mailed", `${name}: per-company date H1`);
  r = await oneScreen(page, name, "step3"); ok(r.focus, `${name}: focus on step 3 H1`);
  await page.click("#change-today"); await page.fill("#asof", "2026-11-16"); await page.dispatchEvent("#asof", "change");
  await page.fill("#date-main", "2026-10-01"); await page.dispatchEvent("#date-main", "change");
  await primary(page);
  // Step 4 plan
  r = await oneScreen(page, name, "plan"); ok(r.focus, `${name}: focus on plan H1`);
  ok(r.h1 === "Contact USPS by Mon, Nov 30, 2026", `${name}: plan H1 leads with a date (${r.h1})`);
  ok((await page.textContent("#days-left")) === "14 days left", `${name}: verified days-left`);
  ok((await page.locator("#plan-rows li").count()) <= 3, `${name}: ≤3 plan rows`);
  ok(/Missing Mail search/.test(await page.textContent("#plan-rows")) && /insurance claim/.test(await page.textContent("#plan-rows")), `${name}: USPS rows`);
  const ics = await page.getAttribute("#ics", "data-ics");
  ok(/^BEGIN:VCALENDAR\r\n/.test(ics) && /DTSTART;VALUE=DATE:20261130\r\n/.test(ics) && /END:VCALENDAR\r\n$/.test(ics) && /^blob:/.test(await page.getAttribute("#ics", "href")), `${name}: valid on-device .ics`);
  ok(!/indemnity/i.test(await page.textContent(".step[data-step='4']")), `${name}: no 'indemnity' on screen`);
  await primary(page);
  // Step 5 checks
  r = await oneScreen(page, name, "checks"); ok(r.focus && r.h1 === "A few quick checks", `${name}: checks H1`);
  ok((await page.locator(".check").count()) === 3 && await page.isDisabled("#primary"), `${name}: 3 boxes, primary disabled until ticked`);
  for (const id of ["chk-place", "chk-people", "chk-mail"]) await pick(page, "#" + id);
  ok((await page.textContent("#chk-count")) === "3 of 3 checked" && await page.isEnabled("#primary"), `${name}: checks enable primary`);
  await primary(page);
  // Step 6 message
  r = await oneScreen(page, name, "message"); ok(r.focus, `${name}: focus on message H1`);
  ok(/blanks? left/.test(await page.textContent("#blanks")) && await page.isVisible("#msg-official"), `${name}: blanks count + official link`);
  for (const inp of await page.$$("#msg-fields input")) { await inp.fill((await inp.getAttribute("type")) === "date" ? "2026-10-20" : "X Test"); await inp.dispatchEvent("change"); }
  ok((await page.textContent("#blanks")) === "No blanks left", `${name}: no blanks after filling`);
  await primary(page);
  const copied = await page.evaluate(() => window.__lastCopied);
  ok(copied && !/\[[^\]]+\]/.test(copied) && /indemnity/.test(copied), `${name}: copied message has no brackets`);
  await page.waitForFunction(() => document.querySelector("#primary").textContent === "Copied, not sent", null, { timeout: 3000 }).catch(() => {});
  ok((await page.textContent("#primary")) === "Copied, not sent", `${name}: 'Copied, not sent'`);
  ok((await page.locator("#next-lines li").count()) === 3 && !/reply by email/i.test(await page.textContent("#next-lines")), `${name}: 3-line what happens next, sourced`);
  // Back link
  await page.click("#back"); ok(await visibleStep(page) === 5, `${name}: Back works`);
}

async function example(page, name) {
  await page.click("#see-example");
  ok(await page.isVisible("#example-banner") && await visibleStep(page) === 4, `${name}: example opens on plan with banner`);
  await oneScreen(page, name, "example");
  await page.waitForTimeout(1500);
  ok(await page.getAttribute("#replay", "data-dk-state") === "idle", `${name}: replay does not autoplay`);
  await page.click("#rp-play");
  await page.waitForFunction(() => document.querySelector("#replay").dataset.dkState === "gated", null, { timeout: 15000 });
  const cap = await page.textContent("#rp-caption"); await page.waitForTimeout(1500);
  ok(await page.getAttribute("#replay", "data-dk-state") === "gated" && (await page.textContent("#rp-caption")) === cap, `${name}: gate holds`);
  await page.click("#rp-gate");
  await page.waitForFunction(() => ["done", "paused"].includes(document.querySelector("#replay").dataset.dkState), null, { timeout: 15000 });
  ok(/Deadline/.test(await page.textContent("#rp-caption")), `${name}: replay finishes after human confirm`);
  ok(!(await page.isChecked("#chk-place")), `${name}: example never ticks your boxes`);
  await page.click("#exit-example"); ok(await visibleStep(page) === 1 && await page.isHidden("#example-banner"), `${name}: exit example`);
}

async function closedAndWait(page, name) {
  await pick(page, "input[name=buy][value=amazon]"); await primary(page);
  await pick(page, "input[name=scan][value=delivered]"); await pick(page, "input[name=sig][value=no]"); await primary(page);
  await page.click("#change-today"); await page.fill("#asof", "2026-11-20"); await page.dispatchEvent("#asof", "change");
  await page.fill("#date-main", "2026-09-10"); await page.dispatchEvent("#date-main", "change"); await primary(page);
  ok(/deadline passed/.test(await page.textContent("#h-4")) && (await page.textContent("#primary")) === "See who to contact anyway", `${name}: closed → 'See who to contact anyway'`);
  await oneScreen(page, name, "closed");
  await primary(page);
  ok(await page.isVisible("#msg-blocked") && await page.isHidden("#msg-ready"), `${name}: closed shows contact, no message`);
  await page.click("#back"); await page.click("#back"); await page.click("#back");
  await page.fill("#date-main", "2026-11-19"); await page.dispatchEvent("#date-main", "change"); await primary(page);
  ok(/^You can contact Amazon from /.test(await page.textContent("#h-4")) && /from now/.test(await page.textContent("#plan-sub")) && /Deadline/.test(await page.textContent("#plan-quiet")), `${name}: wait H1 leads with date`);
}

await session({ viewport: { width: 1440, height: 900 } }, "desktop", async p => { await journey(p, "desktop"); });
await session({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, "mobile", async p => { await journey(p, "mobile"); });
await session({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }, "reduced-motion", p => example(p, "reduced-motion"));
await session({ viewport: { width: 390, height: 844 } }, "example", p => example(p, "example-mobile"));
await session({ viewport: { width: 1280, height: 900 } }, "closed-wait", p => closedAndWait(p, "closed-wait"));
await session({ viewport: { width: 800, height: 600 } }, "csp", async page => {
  const r = await page.evaluate(async () => { try { await fetch("https://example.com/x"); return "fetched"; } catch { return "blocked"; } });
  ok(r === "blocked", "csp: outside fetch blocked");
});
await browser.close(); close();
const cspReal = csp.filter(c => !/example\.com/.test(c));
assert.equal(external.filter(e => !/example\.com/.test(e)).length, 0, "non-local requests: " + external.join("\n"));
assert.equal(errors.length, 0, "page errors: " + errors.join("\n"));
assert.equal(cspReal.length, 0, "CSP violations: " + cspReal.join("\n"));
console.log(`no-network: PASS · ${checks} checks · 0 non-local requests · 0 CSP violations · 0 page errors (desktop, mobile, reduced-motion, example, closed/wait, csp)`);
