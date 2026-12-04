// v3 e2e: two screens, paste first. Fails on any non-local request, CSP violation or page error.
// KILL TEST (v3.1): paste → Get my answer → Copy = 3 user actions to a correct copied draft, desktop and 390px. Run: node tests/e2e/v3.test.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const { url, close } = await serve(ROOT);
const origin = new URL(url).origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const external = [], errors = [], csp = [], timings = {};
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };
const ASOF = "2026-11-23";
async function session(opts, name, fn) {
  const ctx = await browser.newContext({ locale: "en-US", permissions: ["clipboard-read", "clipboard-write"], ...opts });
  await ctx.route("**/*", r => { const u = r.request().url(); if (u.startsWith(origin + "/") || u.startsWith("data:") || u.startsWith("blob:")) return r.continue(); external.push(`${name}: ${u}`); return r.abort("blockedbyclient"); });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  page.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await page.goto(`${url}?asof=${ASOF}`, { waitUntil: "networkidle" });
  await page.waitForSelector("body[data-ready='1']");
  await fn(page); await ctx.close();
}
const screen = p => p.evaluate(() => Number(document.body.dataset.screen));
const focusIs = (p, id) => p.evaluate(i => document.activeElement && document.activeElement.id === i, id);
const s1Words = p => p.evaluate(() => { const n = document.querySelector("#s1").cloneNode(true); n.querySelectorAll(".s1-aside").forEach(el => el.remove()); return n.innerText.split(/\s+/).filter(Boolean).length; });

async function kill(page, name) {
  const words = await s1Words(page); ok(words <= 60, `${name}: screen 1 stays short (got ${words}; was ≤45 before date chips)`); timings[name + "_words"] = words;
  await page.evaluate(t => navigator.clipboard.writeText(t), "1Z999AA10123456784"); // the user's clipboard, before the flow
  let actions = 0; const t0 = Date.now();
  await page.focus("#paste"); await page.keyboard.press("Control+V"); actions++;              // 1: paste
  await page.waitForFunction(() => /Matches UPS format · not verified/.test(document.querySelector("#chip-out").textContent));
  const PAUSE = 600; await page.waitForTimeout(PAUSE); // proves no auto-advance; subtracted from timings
  ok(await screen(page) === 1, `${name}: paste does not auto-advance (red-team 1)`);
  ok(/Tracking ••••6784/.test(await page.textContent("#fields")), `${name}: extracted fields under the paste`);
  ok(/Date from the tracking page or order/.test(await page.textContent("#when-wrap")) && (await page.locator(".date-pick[aria-pressed=true]").count()) === 0, `${name}: date chips present, none prefilled`);
  await page.click("#go"); actions++;                                                        // 2: Get my answer
  await page.waitForSelector("body[data-trail='done']", { timeout: 5000 });
  const tScreen2 = Date.now() - t0;
  ok(await focusIs(page, "h1-2"), `${name}: focus on screen 2 H1`);
  ok((await page.textContent("#h1-2")) === "File a UPS claim", `${name}: guessed date → no exact deadline in H1`);
  ok(/File within 60 days of the scheduled delivery date\./.test(await page.textContent("#date-text")), `${name}: rule instead of a date`);
  ok(/Scheduled delivery/.test(await page.textContent("#said-wrap")) && (await page.inputValue("#said")) === "", `${name}: date labeled by meaning, "Set the date" inline`);
  ok(!(await page.isVisible("#ics-contact")) && !(await page.isVisible("#ics-deadline")), `${name}: no calendar event on a guessed date`);
  ok(/^Paste into: the UPS claim form/.test(await page.textContent("#msg-to")) && /Copies text only\. Nothing is sent\./.test(await page.textContent("#copy-note")), `${name}: Paste into + copies-text-only note`);
  const copyBox = await page.locator("#copy").boundingBox(); const vh = page.viewportSize().height;
  ok(copyBox && copyBox.y + copyBox.height <= vh, `${name}: Copy is above the fold (${Math.round(copyBox.y)} of ${vh})`);
  await page.click("#copy"); actions++;                                                      // 3: copy
  await page.waitForFunction(() => /Copied/.test(document.querySelector("#copy-label").textContent));
  const total = Date.now() - t0;
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(actions === 3, `${name}: 3 actions (paste, Get my answer, Copy)`);
  ok(/^Lost package inquiry, tracking 1Z999AA10123456784\n\nHello,/.test(clip) && /I have not received the package\./.test(clip), `${name}: clipboard has the filled draft`);
  ok(!/\[delivered date\]|I have checked|on \[|mailed on/.test(clip), `${name}: draft leaves out unknown dates and unchecked actions`);
  ok(/^Copied$/.test(await page.textContent("#copy-label")) && await page.isVisible("#copy .tick"), `${name}: Copied ✓ shown`);
  timings[name] = { paste_to_screen2_ms: tScreen2 - PAUSE, paste_to_copied_ms: total - PAUSE, note: "automation time, excludes the 600 ms no-auto-advance check" };
}
async function flows(page, name) {
  // live chip on typing, no auto-advance
  await page.fill("#paste", "112-1234567-1234567");
  ok(/Matches Amazon order format · not verified/.test(await page.textContent("#chip-out")), `${name}: live chip for Amazon order`);
  ok(await screen(page) === 1, `${name}: typing does not advance`);
  await page.keyboard.press("Enter"); await page.waitForSelector("body[data-trail='done']");
  ok((await page.textContent("#h1-2")) === "Contact Amazon", `${name}: Amazon, guessed date → no date in H1`);
  ok(/48 hours after it’s marked delivered/.test(await page.textContent("#date-text")), `${name}: Amazon rule shown`);
  ok(/Carrier not known · Order ••••4567/.test(await page.textContent("#who-kicker")), `${name}: order only → carrier not known, still a draft`);
  ok(await page.isVisible("#msg") && /Amazon order 112-1234567-1234567/.test(await page.inputValue("#msg")), `${name}: order-only marketplace draft`);
  ok(!/tracking \[tracking number\]/.test(await page.inputValue("#msg")), `${name}: draft drops the unknown tracking number`);
  ok(/Marked delivered/.test(await page.textContent("#said-wrap")) && /depends on that date/.test(await page.textContent("#flag")), `${name}: date-sensitivity flag`);
  ok(!(await page.isVisible("#ics-contact")) && !(await page.isVisible("#ics-deadline")), `${name}: no reminders without a date`);
  await page.selectOption("#said", { label: "yesterday" });
  ok(/^Wait until Tue, Nov 24, 2026, then contact Amazon$/.test(await page.textContent("#h1-2")), `${name}: Amazon wait H1 once the date is set`);
  ok(/changed the answer/.test(await page.textContent("#flag")), `${name}: answer change flagged`);
  ok(/Remind me to contact Amazon/.test(await page.textContent("#ics-contact")) && !(await page.isVisible("#ics-deadline")), `${name}: contact reminder only; no 30-day deadline from marked-delivered`);
  ok(/You can send this from Tue, Nov 24, 2026/.test(await page.textContent("#msg-to")), `${name}: held message`);
  ok(await page.isVisible("#expected-wrap") && /Expected delivery/.test(await page.textContent("#expected-wrap")), `${name}: expected-delivery chip shown`);
  await page.selectOption("#said", { label: "2–3 days ago" });
  ok((await page.textContent("#h1-2")) === "Contact Amazon", `${name}: 2–3 days ago is approximate — no exact deadline in H1`);
  ok(!(await page.isVisible("#ics-contact")) && !(await page.isVisible("#ics-deadline")), `${name}: no calendar event on an approximate date`);
  ok(/Updated\./.test(await page.evaluate(() => new Promise(r => setTimeout(() => r(document.querySelector("#live").textContent), 80)))), `${name}: aria-live announces update`);
  await page.selectOption("#said", { label: "yesterday" });
  await page.selectOption("#expected", { label: "yesterday" });
  ok(/Remind me to contact Amazon/.test(await page.textContent("#ics-contact")) && /Remind me before the deadline/.test(await page.textContent("#ics-deadline")), `${name}: two separate reminders once expected delivery is set`);
  const ics = await page.evaluate(() => window.__ics);
  ok(/^BEGIN:VCALENDAR\r\n/.test(ics.contact) && /DTSTART;VALUE=DATE:20261124\r\n/.test(ics.contact) && /DTSTART;VALUE=DATE:20261222\r\n/.test(ics.deadline), `${name}: on-device .ics, contact + deadline from expected delivery`);
  ok(!/1234567|SUMMARY:.*\d{6,}/.test((ics.contact + ics.deadline).split("\r\n").filter(l => /^SUMMARY/.test(l)).join()), `${name}: no number in event titles`);
  // switch who
  await page.selectOption("#who", "ebay"); ok(/^Message the seller on eBay now$/.test(await page.textContent("#h1-2")), `${name}: switch to eBay`);
  ok(/^Paste into: eBay’s message to the seller/.test(await page.textContent("#msg-to")), `${name}: eBay channel`);
  // back keeps input
  await page.click("#back"); ok(await screen(page) === 1 && await focusIs(page, "h1-1"), `${name}: back to screen 1, H1 focused`);
  ok((await page.inputValue("#paste")) === "112-1234567-1234567", `${name}: input kept`);
  // 92… digits → ask what the label says, no USPS-vs-FedEx fork
  await page.fill("#paste", "9205590164917312751089");
  ok(await page.isVisible("#choose") && /What does the label or order say\?/.test(await page.textContent("#choose-q")) && (await page.locator("#choose .pick").count()) === 4, `${name}: label question with 4 choices`);
  await page.click("#choose .pick >> text=FedEx"); await page.waitForSelector("body[data-trail='done']");
  ok(/FedEx/.test(await page.textContent("#h1-2")) && await page.isVisible("#shipped"), `${name}: FedEx asks for ship date inline, no guessed deadline`);
  ok(/missing-package report and a separate claim/.test(await page.textContent("#route-note")), `${name}: FedEx report vs claim note`);
  await page.click("#back");
  // pasted page text → fields, then Get my answer
  await page.fill("#paste", ""); await page.click("[data-ex=page]");
  ok(await screen(page) === 1, `${name}: example does not auto-advance`);
  ok((await page.inputValue("#f-delivered")) === "2026-11-21" && (await page.inputValue("#f-shipped")) === "2026-11-14", `${name}: page dates shown as editable fields`);
  await page.click("#go"); await page.waitForSelector("body[data-trail='done']");
  ok(/Missing Mail search now/.test(await page.textContent("#h1-2")) && (await page.inputValue("#shipped")) === "2026-11-14", `${name}: page text → USPS + dates`);
  ok(/November 21, 2026/.test(await page.inputValue("#msg")) && /mailed on November 14, 2026/.test(await page.inputValue("#msg")), `${name}: known dates from page in message`);
  ok(/mailing receipt/.test(await page.textContent("#route-note")), `${name}: USPS receipt note (who to contact)`);
  await page.click("#back");
  // damaged toggle: photos above the draft, no wait
  await page.fill("#paste", "112-1234567-1234567"); await page.check("input[name=prob][value=damaged]", { force: true });
  await page.click('.date-pick[data-date="pick"]'); await page.fill("#when", "2026-11-22"); await page.click("#go"); await page.waitForSelector("body[data-trail='done']");
  ok(/about the damage/.test(await page.textContent("#h1-2")) && !/Wait/.test(await page.textContent("#h1-2")), `${name}: damaged path, no wait`);
  const tip = await page.locator("#tip").boundingBox(), box = await page.locator("#msg").boundingBox();
  ok(await page.isVisible("#tip") && /Take photos/.test(await page.textContent("#tip")) && tip.y < box.y, `${name}: photos advice above the draft`);
  ok(!(await page.isVisible(".faq")), `${name}: FAQs folded`);
  // optional date on screen 1 → given, no guess flag
  await page.click("#back"); await page.check("input[name=prob][value=missing]", { force: true }); await page.fill("#paste", "1Z999AA10123456784"); await page.click('.date-pick[data-date="pick"]'); await page.fill("#when", "2026-11-20"); await page.click("#go"); await page.waitForSelector("body[data-trail='done']");
  ok(/Scheduled delivery/.test(await page.textContent("#said-wrap")) && !(await page.isVisible("#flag")), `${name}: given date, no guess flag`);
  ok(/^File a UPS claim by /.test(await page.textContent("#h1-2")) && await page.isVisible("#ics-deadline") && !(await page.isVisible("#ics-contact")), `${name}: known date → exact deadline + deadline reminder only`);
  // order number, store unknown → store picker → generic draft
  await page.click("#back"); await page.fill("#when", ""); await page.fill("#paste", "#1043");
  ok(/Order number · store unknown/.test(await page.textContent("#chip-out")) && /Which store\?/.test(await page.textContent("#choose-q")), `${name}: store-unknown chip + picker`);
  await page.click("#choose .pick >> text=Another store"); await page.waitForSelector("body[data-trail='done']");
  ok(/^Paste into: the store’s contact form or email/.test(await page.textContent("#msg-to")) && /order #1043/.test(await page.inputValue("#msg")), `${name}: store draft from order number only`);
  ok(!/I have checked/.test(await page.inputValue("#msg")), `${name}: generic draft has no invented checks`);
  // Walmart: verified 2-business-day wait for shipping orders
  await page.selectOption("#who", "walmart");
  ok(/^Chat with Walmart$/.test(await page.textContent("#h1-2")) && /wait 2 business days/.test(await page.textContent("#date-text")), `${name}: Walmart rule without a date`);
  ok(/Bought from/.test(await page.textContent("#who-wrap")), `${name}: Bought from chip sits by the headline`);
  ok(await page.isVisible("#details-edit") && !(await page.isVisible("#carrier")), `${name}: Change details is collapsed to one row`);

  // copy failure → no "Copied", text selected
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("denied")); });
  await page.click("#copy");
  await page.waitForFunction(() => /Text selected/.test(document.querySelector("#copy-label").textContent));
  ok(!/Copied/.test(await page.textContent("#copy-label")) && await page.evaluate(() => { const m = document.querySelector("#msg"); return m.selectionEnd - m.selectionStart === m.value.length; }), `${name}: failed copy selects the text, no "Copied"`);
  // several numbers in pasted text → choices, never the first
  await page.click("#back"); await page.fill("#paste", "UPS shipment 1Z999AA10123456784\nReturn label 1Z999AA10123456799\nDelivered Nov 20");
  ok(/More than one number/.test(await page.textContent("#chip-out")) && (await page.locator("#choose .pick").count()) === 2, `${name}: two numbers → choices`);
  await page.click("#choose .pick >> nth=1");
  ok(/Tracking ••••6799/.test(await page.textContent("#fields")) && /Matches UPS format/.test(await page.textContent("#chip-out")), `${name}: picked number shown`);
  // several delivered dates → a choice, no date used until picked
  await page.fill("#paste", "Delivered Nov 20 to porch.\nUpdate: Delivered Nov 21 to mailroom.\nUPS 1Z999AA10123456784"); await page.click("#go"); await page.waitForSelector("body[data-trail='done']");
  ok((await page.textContent("#h1-2")) === "File a UPS claim", `${name}: two dates → no exact deadline`);
  await page.click("#back");
  ok(/Pick one/.test(await page.textContent("#f-delivered")), `${name}: two dates offered as a choice`);
  await page.fill("#paste", "hello"); await page.click("#go");
  ok(await screen(page) === 1, `${name}: unknown input stays on screen 1`);
}
for (const [name, opts] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["mobile-390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  await session(opts, name, p => kill(p, name));
  await session(opts, name + "-flows", p => flows(p, name));
}
await session({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }, "reduced-motion", async p => {
  await p.fill("#paste", "1Z999AA10123456784");
  ok(!(await p.getAttribute("#chip-out", "class")).includes("snap"), "reduced-motion: no snap animation");
  await p.click("#go"); await p.waitForSelector("body[data-trail='done']"); ok(await focusIs(p, "h1-2"), "reduced-motion: focus on H1");
});
await session({ viewport: { width: 800, height: 600 } }, "csp", async p => {
  ok(await p.evaluate(async () => { try { await fetch("https://example.com/x"); return false; } catch { return true; } }), "csp: outside fetch blocked");
});
await browser.close(); close();
const cspReal = csp.filter(c => !/example\.com/.test(c));
assert.equal(external.filter(e => !/example\.com/.test(e)).length, 0, "non-local: " + external.join("\n"));
assert.equal(errors.length, 0, "page errors: " + errors.join("\n"));
assert.equal(cspReal.length, 0, "CSP: " + cspReal.join("\n"));
console.log(`v3: PASS · ${checks} checks · 0 non-local · 0 CSP · 0 page errors`);
console.log("KILL TEST", JSON.stringify(timings));
