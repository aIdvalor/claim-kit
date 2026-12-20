// Analytics guard. Serves a COPY of the site with a fake project key, stands in for PostHog,
// drives the page, then checks every payload: only allowed events and fixed labels, and
// nothing the visitor pasted or typed. Also checks the key placeholder and Do Not Track send nothing.
// Run: node tests/e2e/analytics.test.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { serve } from "./serve.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const PH = "https://us.i.posthog.com";
const FAKE = "phc_TESTKEYTESTKEYTESTKEY1234";
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };

const tmp = mkdtempSync(join(tmpdir(), "ck-an-"));
cpSync(ROOT, tmp, { recursive: true, filter: s => !/\/(\.git|node_modules|docs|undefined)(\/|$)/.test(s) });
const cfg = join(tmp, "web/analytics.js");
const src = readFileSync(cfg, "utf8");
ok(src.includes("phc_zt7xzu22fPbbxm7VkB6HNKqj3zTVJQM9MnWVzHhpPxFR") && !src.includes("phc_REPLACE_WITH_PROJECT_KEY"), "shipped file carries the PostHog project key");
writeFileSync(cfg, src.replace("phc_zt7xzu22fPbbxm7VkB6HNKqj3zTVJQM9MnWVzHhpPxFR", FAKE));

const { url, close } = await serve(tmp);
const origin = new URL(url).origin;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const ASOF = "2026-11-24";

async function run(name, fn) {
  const ctx = await browser.newContext({ locale: "en-US", permissions: ["clipboard-read", "clipboard-write"] });
  const posts = [], other = [];
  await ctx.route("**/*", r => {
    const u = r.request().url();
    if (u.startsWith(origin + "/") || /^(data|blob):/.test(u)) return r.continue();
    if (u.startsWith(PH + "/")) { posts.push({ url: u, body: r.request().postData() || "" }); return r.fulfill({ status: 200, body: "{}" }); }
    other.push(u); return r.abort("blockedbyclient");
  });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`${url}?asof=${ASOF}`, { waitUntil: "networkidle" });
  await page.waitForSelector("body[data-ready='1']");
  await fn(page);
  await page.waitForTimeout(900);
  await ctx.close();
  ok(other.length === 0, `${name}: no requests except this site and PostHog (${other.join(", ")})`);
  ok(errors.length === 0, `${name}: no page errors or CSP violations (${errors.join(" | ")})`);
  return posts;
}

const TRACK = "1Z999AA10123456784", WHO = "Jane Sentinel", MAIL = "jane.sentinel@example.com";
const posts = await run("flow", async page => {
  await page.click('[data-ex="amazon"]');
  await page.fill("#paste", TRACK);
  await page.waitForTimeout(300);
  // redesign (Dec 7): date chips sit inside the closed "Add a date (optional)" disclosure
  const dm = page.locator("details.opt-more"); if (await dm.count() && !(await dm.evaluate(x => x.open))) await dm.locator("> summary").click();
  await page.click(".date-pick[data-date=yesterday]");
  await page.click("#go");
  await page.waitForFunction(() => document.body.dataset.screen === "2", null, { timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.fill("#msg", `Hi, this is ${WHO}, ${MAIL}. Package ${TRACK} did not arrive.`);
  await page.click("#copy");
  await page.click("#print", { noWaitAfter: true }).catch(() => {});
});
const events = posts.map(p => JSON.parse(p.body));
const names = events.map(e => e.event);
for (const n of ["page_view", "sample_loaded", "result_shown", "cta_click"]) ok(names.includes(n), `flow: ${n} was sent (${names.join(",")})`);
const ALLOWED = new Set(["page_view", "demo_started", "sample_loaded", "file_chosen", "result_shown", "cta_click", "waitlist_submit"]);
const SAFE_KEYS = new Set(["site", "page", "cta", "sample", "kind", "$process_person_profile", "$current_url", "$host", "$pathname", "$lib"]);
const all = posts.map(p => p.body).join("\n");
for (const e of events) {
  ok(ALLOWED.has(e.event), `event name allowed: ${e.event}`);
  ok(e.api_key === FAKE, "uses the one configured key");
  for (const k of Object.keys(e.properties)) ok(SAFE_KEYS.has(k), `property key allowed: ${k}`);
  ok(e.properties.$process_person_profile === false, "person profiles off on every event");
  ok(!/[#?]/.test(e.properties.$current_url), "URL has no hash or query (asof param and share hash stay out)");
  ok(e.properties.site === "claimkit", "site label");
}
for (const bad of [TRACK, "6784", WHO, "Sentinel", MAIL, "@example.com", "112-1234567", "UPS", "Amazon", "USPS", "asof", "2026-11"]) ok(!all.includes(bad), `payloads never contain "${bad}"`);
ok(posts.every(p => p.url.includes("ip=0")), "IP not requested to be stored (ip=0)");
ok(events.filter(e => e.event === "cta_click").every(e => /^[a-z_]+$/.test(e.properties.cta)), "CTA labels are fixed words");
ok(events.some(e => e.event === "sample_loaded" && e.properties.sample === "amazon"), "sample label is a fixed word");

// Do Not Track
const c2 = await browser.newContext(); await c2.addInitScript(() => Object.defineProperty(navigator, "doNotTrack", { get: () => "1" }));
const d = []; await c2.route("**/*", r => { const u = r.request().url(); if (u.startsWith(PH)) { d.push(u); return r.fulfill({ status: 200, body: "{}" }); } return r.continue(); });
const p2 = await c2.newPage(); await p2.goto(url, { waitUntil: "networkidle" }); await p2.click('[data-ex="ups"]'); await p2.waitForTimeout(800); await c2.close();
ok(d.length === 0, "Do Not Track: zero requests to PostHog");

// Placeholder key (a copy with the key swapped back to the placeholder)
const tmpP = mkdtempSync(join(tmpdir(), "ck-ph-"));
cpSync(ROOT, tmpP, { recursive: true, filter: s => !/\/(\.git|node_modules|docs|undefined)(\/|$)/.test(s) });
writeFileSync(join(tmpP, "web/analytics.js"), readFileSync(join(ROOT, "web/analytics.js"), "utf8").replace("phc_zt7xzu22fPbbxm7VkB6HNKqj3zTVJQM9MnWVzHhpPxFR", "phc_REPLACE_WITH_PROJECT_KEY"));
const s3 = await serve(tmpP); const c3 = await browser.newContext(); const pl = [];
await c3.route("**/*", r => { const u = r.request().url(); if (u.startsWith(PH)) { pl.push(u); return r.fulfill({ status: 200, body: "{}" }); } return r.continue(); });
const p3 = await c3.newPage(); await p3.goto(s3.url, { waitUntil: "networkidle" }); await p3.click('[data-ex="ups"]'); await p3.waitForTimeout(800); await c3.close(); s3.close();
ok(pl.length === 0, "placeholder key: zero requests to PostHog");

await browser.close(); close(); rmSync(tmp, { recursive: true, force: true });
console.log(`analytics: ${checks} checks passed; ${events.length} events in the flow: ${names.join(", ")}`);
