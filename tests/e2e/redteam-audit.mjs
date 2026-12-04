// Red-team audit: axe at 1920/1440/1024/768/375/320, overflow, legal in view, trail mid+done shots.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../..");
const OUT = process.env.OUT || "/workspace/portfolio/screenshots-claimkit/2026-12-01-redteam";
mkdirSync(OUT, { recursive: true });
const { url, close } = await serve(ROOT);
const origin = new URL(url).origin;
const ASOF = "2026-11-23";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"] });
const errors = [], external = [], csp = [];
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

const VPS = [
  ["1920", { width: 1920, height: 1080 }],
  ["1440", { width: 1440, height: 900 }],
  ["1024", { width: 1024, height: 768 }],
  ["768", { width: 768, height: 1024 }],
  ["375", { width: 375, height: 812, isMobile: true, hasTouch: true }],
  ["320", { width: 320, height: 568, isMobile: true, hasTouch: true }],
];

async function axe(p, label) {
  await p.addScriptTag({ url: url + "tests/e2e/node_modules/axe-core/axe.min.js" });
  const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })).violations
    .map(v => `${v.id} (${v.impact}): ${v.nodes.length} node(s) ${v.nodes.slice(0, 2).map(n => n.target.join(" ")).join(", ")}`));
  ok(r.length === 0, `axe ${label}:\n  ${r.join("\n  ")}`);
}

async function overflow(p, label) {
  const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(o <= 0, `${label}: horizontal overflow ${o}px`);
}

async function legalInView(p, label) {
  const box = await p.locator("header .legal").boundingBox();
  const vh = p.viewportSize().height;
  const visible = box && box.y >= 0 && box.y + Math.min(box.height, 8) <= vh;
  ok(visible, `${label}: Not legal advice. in first viewport (y=${box && Math.round(box.y)} h=${box && Math.round(box.height)} vh=${vh})`);
  const text = await p.locator("header .legal").textContent();
  ok(text === "Not legal advice.", `${label}: legal line verbatim (${JSON.stringify(text)})`);
}

async function session(opts, name, fn) {
  const ctx = await b.newContext({ locale: "en-US", deviceScaleFactor: name.includes("1920") || name.includes("1440") ? 1 : 2, ...opts });
  await ctx.route("**/*", r => {
    const u = r.request().url();
    if (u.startsWith(origin + "/") || /^(data|blob):/.test(u)) return r.continue();
    external.push(`${name}: ${u}`); return r.abort("blockedbyclient");
  });
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  p.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await fn(ctx, p, name);
  await ctx.close();
}

async function gotoReady(p, path) {
  await p.goto(url + path, { waitUntil: "networkidle" });
  await p.waitForSelector("body[data-ready='1']");
}

async function resultDone(p) {
  await p.fill("#paste", "1Z999AA10123456784");
  await p.click('.date-pick[data-date="yesterday"]');
  await p.click("#go");
  await p.waitForSelector("body[data-trail='done']", { timeout: 5000 });
}

for (const [name, vp] of VPS) {
  const mobile = vp.width <= 375;
  await session({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch }, `empty-${name}`, async (_c, p) => {
    await gotoReady(p, `?asof=${ASOF}`);
    await legalInView(p, `empty ${name}`);
    await overflow(p, `empty ${name}`);
    await axe(p, `empty ${name}`);
  });
  await session({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch }, `result-${name}`, async (_c, p) => {
    await gotoReady(p, `?asof=${ASOF}`);
    await resultDone(p);
    await legalInView(p, `result ${name}`);
    await overflow(p, `result ${name}`);
    await axe(p, `result ${name}`);
    ok(/Not legal advice\./.test(await p.textContent("footer")), `result ${name}: footer disclaimer`);
    ok(await p.locator("#trail li[data-state=done]").count() === 3, `result ${name}: trail finished (3 checks)`);
  });
  await session({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch }, `method-${name}`, async (_c, p) => {
    await p.goto(url + "method.html", { waitUntil: "networkidle" });
    await legalInView(p, `method ${name}`);
    await overflow(p, `method ${name}`);
    await axe(p, `method ${name}`);
  });
}

// Tooltip + invalid, one desktop and one mobile
await session({ viewport: { width: 1440, height: 900 } }, "tooltip-1440", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await p.locator('.info[data-tip="tt-private"]').focus();
  await p.waitForSelector("#tt-private.on");
  await axe(p, "tooltip 1440");
});
await session({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }, "invalid-375", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await p.click("#go");
  await p.waitForFunction(() => /Paste a tracking or order number first/.test(document.querySelector("#chip-out").textContent));
  await legalInView(p, "invalid 375");
  await axe(p, "invalid 375");
});

// Screenshots
async function shot(p, file, fullPage = false) {
  await p.screenshot({ path: `${OUT}/${file}`, fullPage, animations: "disabled" });
  console.log("shot", file);
}

await session({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, "shot-320", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await shot(p, "01-mobile-320-empty-legal.png");
  await resultDone(p);
  await shot(p, "02-mobile-320-result.png");
});
await session({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, "shot-390", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await resultDone(p);
  await shot(p, "03-mobile-390-result-copy-fold.png");
});
await session({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, "shot-1920", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await shot(p, "04-desktop-1920-empty.png");
  await resultDone(p);
  await shot(p, "05-desktop-1920-result.png");
  await shot(p, "06-desktop-1920-result-full.png", true);
  await p.locator('.term[data-tip="tt-dates"]').focus();
  await p.waitForSelector("#tt-dates.on");
  await shot(p, "07-desktop-1920-tooltip.png");
});
await session({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, "shot-trail-mid", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}&trail=mid`);
  await p.fill("#paste", "1Z999AA10123456784");
  await p.click('.date-pick[data-date="yesterday"]');
  await p.click("#go");
  await p.waitForFunction(() => document.body.dataset.trail === "run");
  await p.waitForSelector('#trail li[data-state="now"]');
  await p.waitForTimeout(200);
  await shot(p, "08-desktop-1440-trail-mid.png");
});
await session({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, "shot-trail-done", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await resultDone(p);
  await shot(p, "09-desktop-1440-trail-done.png");
  await p.click("#go").catch(() => {});
});
await session({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, "shot-method", async (_c, p) => {
  await p.goto(url + "method.html", { waitUntil: "networkidle" });
  await shot(p, "10-desktop-1920-method.png");
  await shot(p, "11-desktop-1920-method-full.png", true);
});
await session({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, "shot-375-trail-mid", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}&trail=mid`);
  await p.fill("#paste", "1Z999AA10123456784");
  await p.click("#go");
  await p.waitForSelector('#trail li[data-state="now"]');
  await p.waitForTimeout(200);
  await shot(p, "12-mobile-375-trail-mid.png");
});
await session({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, "shot-invalid", async (_c, p) => {
  await gotoReady(p, `?asof=${ASOF}`);
  await p.click("#go");
  await p.waitForFunction(() => /Paste a tracking or order number first/.test(document.querySelector("#chip-out").textContent));
  await shot(p, "13-desktop-1440-invalid.png");
});

await b.close(); close();
ok(external.length === 0, `no external: ${external.join("; ")}`);
ok(csp.length === 0, `no csp: ${csp.join("; ")}`);
ok(errors.length === 0, `no page errors: ${errors.join("; ")}`);
console.log(`redteam-audit: PASS · ${checks} checks · 0 non-local · 0 CSP · 0 page errors. Shots in ${OUT}`);
