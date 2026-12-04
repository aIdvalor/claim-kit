// v2 screenshots + mobile measurements. Writes to OUT (default /workspace/portfolio/ux-interactive-shots).
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = process.env.OUT || "/workspace/portfolio/ux-interactive-shots";
const { url, close } = await serve(ROOT);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"] });
const measure = p => p.evaluate(() => ({ words: document.body.innerText.trim().split(/\s+/).length, height: document.documentElement.scrollHeight }));
for (const [tag, vp] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
  const c = await b.newContext({ viewport: vp, deviceScaleFactor: 2 });
  await c.route("**/*", r => r.request().url().startsWith(url) ? r.continue() : r.abort());
  const p = await c.newPage(); await p.goto(url, { waitUntil: "networkidle" }); await p.waitForSelector("body[data-ready='1']");
  const m = { step1: await measure(p) };
  await p.screenshot({ path: `${OUT}/claimkit-v2-${tag}-step1.png` });
  await p.check("input[name=buy][value=self]"); await p.check("input[name=carrier][value=usps]"); await p.click("#primary");
  await p.check("input[name=scan][value=delivered]"); await p.check("input[name=sig][value=no]"); await p.click("#primary");
  await p.click("#change-today"); await p.fill("#asof", "2026-11-16"); await p.dispatchEvent("#asof", "change");
  await p.fill("#date-main", "2026-10-01"); await p.dispatchEvent("#date-main", "change"); await p.click("#primary");
  m.plan = await measure(p); await p.screenshot({ path: `${OUT}/claimkit-v2-${tag}-plan.png`, fullPage: true });
  await p.click("#primary"); await p.click("#skip-checks");
  await p.fill("#msg-fields input[data-key=name]", "Alex Doe"); await p.fill("#msg-fields input[data-key=tracking]", "DEMO-0000-0000-0000");
  m.message = await measure(p); await p.screenshot({ path: `${OUT}/claimkit-v2-${tag}-message.png`, fullPage: true });
  await p.goto(url, { waitUntil: "networkidle" }); await p.waitForSelector("body[data-ready='1']"); await p.click("#see-example");
  m.example = await measure(p); await p.screenshot({ path: `${OUT}/claimkit-v2-${tag}-example.png`, fullPage: true });
  console.log(tag, JSON.stringify(m)); await c.close();
}
await b.close(); close();
