// Personal deadline report: no-network guard, axe at 390 and 1280, share hash, print, looks-off link, screenshots.
// Run: node tests/e2e/report.test.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../..");
const OUT = process.env.OUT || "/workspace/portfolio/screenshots-claimkit";
mkdirSync(OUT, { recursive: true });
const { url, close } = await serve(ROOT);
const origin = new URL(url).origin;
const ASOF = "2026-11-23";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"] });
const external = [], errors = [], csp = [], notFound = [];
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };

async function axe(p, label) {
  await p.addScriptTag({ url: url + "tests/e2e/node_modules/axe-core/axe.min.js" });
  const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })).violations
    .map(v => `${v.id} (${v.impact}): ${v.nodes.length} node(s) ${v.nodes.slice(0, 2).map(n => n.target.join(" ")).join(", ")}`));
  ok(r.length === 0, `axe ${label}:\n  ${r.join("\n  ")}`);
}

async function session(opts, name, fn) {
  const ctx = await b.newContext({ locale: "en-US", deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"], ...opts });
  // PostHog visit counter (analytics-posthog) is on for real visitors; run this guard with Do Not Track on,
  // which switches the counter off, so it still proves the page itself makes 0 non-local requests.
  // tests/e2e/analytics.test.mjs checks the counter's payloads separately.
  await ctx.addInitScript(() => Object.defineProperty(navigator, "doNotTrack", { get: () => "1" }));
  await ctx.route("**/*", r => {
    const u = r.request().url();
    if (u.startsWith(origin + "/") || /^(data|blob):/.test(u)) return r.continue();
    external.push(`${name}: ${u}`); return r.abort("blockedbyclient");
  });
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  p.on("response", r => { if (r.status() === 404 && !r.url().endsWith("/favicon.ico")) notFound.push(r.url()); });
  p.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await p.addInitScript(() => document.addEventListener("securitypolicyviolation", e => console.error("Refused to (CSP) " + e.violatedDirective + " " + e.blockedURI)));
  await fn(ctx, p, name);
  await ctx.close();
}

for (const [name, opts] of [
  ["desktop", { viewport: { width: 1280, height: 900 } }],
  ["mobile", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
]) {
  await session(opts, name, async (ctx, p, name) => {
    await p.goto(`${url}?asof=${ASOF}`, { waitUntil: "networkidle" });
    await p.waitForSelector("body[data-ready='1']");
    ok((await p.locator("#s1 h1").count()) === 1, `${name}: one h1 on screen 1`);
    ok(/Not legal advice\./.test(await p.textContent("footer")), `${name}: footer disclaimer`);
    await axe(p, `${name} empty`);
    await p.screenshot({ path: `${OUT}/report-${name}-empty.png`, fullPage: name === "desktop" });

    // paste UPS example, set yesterday so the deadline is exact
    await p.fill("#paste", "1Z999AA10123456784");
    await p.waitForFunction(() => /Matches UPS format/.test(document.querySelector("#chip-out").textContent));
    if (!(await p.$eval("details.opt-more", d => d.open))) await p.click("details.opt-more > summary"); // a2 keeps the date chips behind "Add a date (optional)"
    await p.click('.date-pick[data-date="yesterday"]');
    await p.click("#go");
    await p.waitForSelector("body[data-trail='done']");
    const h1 = (await p.textContent("#h1-2")).trim();
    ok(h1 === "File a UPS claim by Thu, Jan 21, 2027", `${name}: editorial headline (${h1})`);
    ok(await p.evaluate(() => document.activeElement && document.activeElement.id === "h1-2"), `${name}: focus on headline`);
    ok((await p.locator("h1:visible").count()) === 1, `${name}: one visible h1`);
    ok(/Start a claim on the UPS claims page/.test(await p.textContent("#next")), `${name}: next step`);
    ok((await p.locator("#deadlines li").count()) >= 1 && (await p.locator("#deadlines li").count()) <= 3, `${name}: 1–3 deadlines`);
    ok(/Jan 21/.test(await p.textContent("#deadlines")), `${name}: deadline list names Jan 21`);
    ok(/Not legal advice\./.test(await p.textContent("footer")), `${name}: disclaimer still verbatim`);
    ok(/Not from a store/.test(await p.textContent("#who-wrap")), `${name}: Bought from is unambiguous on a carrier-only case`);
    ok(!(/Not sure/.test(await p.textContent("#who-wrap"))), `${name}: Bought from no longer says Not sure`);
    const msgBox = await p.evaluate(() => { const m = document.querySelector("#msg"); return { scroll: m.scrollHeight, client: m.clientHeight, more: m.classList.contains("has-more") }; });
    if (name === "desktop") {
      ok(msgBox.scroll <= msgBox.client + 4 && !msgBox.more, `${name}: full draft is visible, not clipped (${msgBox.scroll} of ${msgBox.client})`);
      ok(/I am stating only what/.test(await p.inputValue("#msg")), `${name}: draft includes the closing line`);
    } else {
      const copyBox = await p.locator("#copy").boundingBox(); const vh = p.viewportSize().height;
      ok(copyBox && copyBox.y + copyBox.height <= vh, `${name}: Copy stays above the fold (${copyBox && Math.round(copyBox.y + copyBox.height)} of ${vh})`);
    }
    ok(/^#r=/.test(await p.evaluate(() => location.hash)), `${name}: result in hash`);
    const hash = await p.evaluate(() => location.hash);
    ok(!/1Z999|Jane|@|tracking|6784/i.test(hash), `${name}: hash has no tracking or identifiers`);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(ov <= 1, `${name}: no horizontal overflow (${ov}px)`);
    await p.waitForTimeout(900); // let the entrance fade finish so axe reads full-opacity colours
    await axe(p, `${name} report`);
    await p.screenshot({ path: `${OUT}/report-${name}-result.png`, fullPage: true });

    // share
    await p.click("#share");
    await p.waitForFunction(() => /Link copied|address bar/.test(document.getElementById("share").textContent), null, { timeout: 3000 });
    const copied = await p.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch { return window.__share; } });
    ok(/#r=/.test(copied), `${name}: copied link has hash`);
    ok(!/1Z999|@example|Jane/.test(copied), `${name}: copied link has no identifiers`);
    if (name === "desktop") {
      await p.locator("#report-acts").scrollIntoViewIfNeeded();
      await p.screenshot({ path: `${OUT}/report-desktop-share.png` });
    }

    // print hook
    await p.evaluate(() => { window.__printed = false; window.print = () => { window.__printed = true; }; });
    await p.click("#print");
    ok(await p.evaluate(() => window.__printed === true), `${name}: print or save as PDF calls print()`);

    // looks off: href only — do not navigate (would be an outside request)
    const href = await p.getAttribute("#looks-off", "href");
    ok(/^https:\/\/github\.com\/aIdvalor\/claim-kit\/issues\/new\?/.test(href), `${name}: looks-off opens the public issue form`);
    ok(/template=looks-off\.yml/.test(href), `${name}: issue template`);
    ok(!/1Z999|@example|Jane/.test(href), `${name}: issue URL has no identifiers`);
    ok(/public GitHub issue/.test(await p.textContent("#looks-off-note")), `${name}: honest copy under the button`);
    ok(/Reports go to me/.test(await p.textContent("#looks-off-note")), `${name}: reports go to me, no review promise`);
    ok(/Nothing is sent automatically/.test(await p.textContent("#looks-off-note")), `${name}: nothing sent automatically`);
    ok(/made-up details only/.test(await p.textContent("#looks-off-note")), `${name}: made-up details only`);

    if (name === "desktop") {
      // opening the shared hash in a fresh page reconstructs the report, no tracking number
      const q = await ctx.newPage();
      q.on("pageerror", e => errors.push(`shared: ${e.message}`));
      await q.goto(`${url}?asof=${ASOF}${hash}`, { waitUntil: "networkidle" });
      await q.waitForSelector("body[data-trail='done']");
      ok((await q.textContent("#h1-2")).trim() === h1, "shared link shows the same headline");
      ok(!(await q.isHidden("#shared-note")), "shared view names what the link holds");
      ok(!/••••6784|1Z999/.test(await q.textContent("#s2")), "shared view has no tracking number");
      ok(/Not legal advice\./.test(await q.textContent("footer")), "shared view keeps the disclaimer");
      await axe(q, "shared report");
      // damaged hash
      await q.goto(`${url}?asof=${ASOF}&bad=1#r=not-a-valid-share`, { waitUntil: "networkidle" });
      await q.waitForSelector("body[data-ready='1']");
      ok(await q.evaluate(() => document.body.dataset.screen === "1"), "bad hash stays on the paste screen");
      await q.close();
    }

    if (name === "mobile") {
      await p.locator("#deadlines").scrollIntoViewIfNeeded();
      await p.screenshot({ path: `${OUT}/report-mobile-deadlines.png` });
    }

    // guessed date: paste Amazon with no date set, no exact deadline in the report
    await p.click("#back");
    const pressed = p.locator('.date-pick[aria-pressed="true"]');
    if (await pressed.count()) await pressed.first().click();
    await p.fill("#paste", "112-1234567-1234567");
    await p.click("#go");
    await p.waitForSelector("body[data-trail='done']");
    const guessed = await p.textContent("#h1-2");
    ok(guessed.trim() === "Contact Amazon", `${name}: guessed date, no exact deadline (${guessed.trim()})`);
    ok((await p.locator("#deadlines li").count()) >= 1, `${name}: rule shown when the date is guessed`);
    ok(await p.evaluate(() => [...document.querySelectorAll("#deadlines li")].every(li => !li.dataset.state || li.dataset.state === "rule")), `${name}: guessed deadlines are rules, not dates`);
  });
}

// CSP: the report page still blocks outside fetches
await session({ viewport: { width: 800, height: 600 } }, "csp", async (_ctx, p) => {
  await p.goto(`${url}?asof=${ASOF}`, { waitUntil: "networkidle" });
  await p.waitForSelector("body[data-ready='1']");
  ok(await p.evaluate(async () => { try { await fetch("https://example.com/x"); return false; } catch { return true; } }), "csp: outside fetch blocked");
});

await b.close(); close();
const cspReal = csp.filter(c => !/example\.com/.test(c));
assert.equal(external.filter(e => !/example\.com/.test(e)).length, 0, "non-local requests:\n" + external.join("\n"));
assert.equal(errors.length, 0, "page errors:\n" + errors.join("\n"));
assert.equal(cspReal.length, 0, "CSP violations:\n" + cspReal.join("\n"));
assert.equal(notFound.length, 0, "404s:\n" + notFound.join("\n"));
console.log(`deadline-report e2e: PASS · ${checks} checks · 0 non-local · 0 CSP · 0 page errors. Screenshots in ${OUT}`);
