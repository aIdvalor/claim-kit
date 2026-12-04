// v3.1 screenshots → OUT/claimkit-v3-{desktop,mobile}-{screen1,screen2}.png, plus state shots.
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = process.env.OUT || "/workspace/portfolio/ux-interactive-shots";
const { url, close } = await serve(ROOT);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"] });
for (const [tag, vp] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
  const c = await b.newContext({ viewport: vp, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
  await c.route("**/*", r => r.request().url().startsWith(url) ? r.continue() : r.abort());
  const p = await c.newPage(); await p.goto(url + "?asof=2026-11-23", { waitUntil: "networkidle" }); await p.waitForSelector("body[data-ready='1']");
  const full = tag === "mobile";
  // kill-test flow: paste → Get my answer → Copy (guessed date: rule, no exact deadline)
  await p.fill("#paste", "1Z999AA10123456784"); await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-screen1.png` });
  await p.click("#go"); await p.waitForSelector("body[data-trail='done']"); await p.click("#copy"); await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-screen2.png`, fullPage: full });
  // guessed date (Amazon) → then set the date → wait + two reminders
  await p.click("#back"); await p.fill("#paste", "112-1234567-1234567"); await p.click("#go"); await p.waitForSelector("body[data-trail='done']"); await p.waitForTimeout(200);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-guessed-date.png`, fullPage: full });
  await p.selectOption("#said", { label: "2–3 days ago" }); await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-approx-date.png`, fullPage: full });
  await p.selectOption("#said", { label: "yesterday" });
  await p.selectOption("#expected", { label: "yesterday" }); await p.waitForTimeout(1100);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-date-set-reminders.png`, fullPage: full });
  // label question for a 92… number
  await p.click("#back"); await p.fill("#paste", "9205590164917312751089"); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-label-question.png` });
  // pasted tracking page → extracted fields
  await p.fill("#paste", ""); await p.click("[data-ex=page]"); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-page-fields.png` });
  // damage: photos advice above the draft
  await p.fill("#paste", "112-1234567-1234567"); await p.check("input[name=prob][value=damaged]", { force: true }); await p.click("#go"); await p.waitForSelector("body[data-trail='done']"); await p.waitForTimeout(200);
  await p.screenshot({ path: `${OUT}/claimkit-v3-${tag}-damage.png`, fullPage: full });
  await c.close();
}
await b.close(); close();
