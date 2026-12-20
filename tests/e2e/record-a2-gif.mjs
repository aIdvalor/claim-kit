// Local README hero recording: made-up UPS example only, no network, no model.
// Writes PNG frames to /tmp/claimkit-gif/frames. Encode separately with ffmpeg.
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = process.env.OUT || '/tmp/claimkit-gif/frames';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const { url, close } = await serve(ROOT);
const origin = url.replace(/\/$/, '');
const chrome = process.env.CHROME || '/usr/bin/google-chrome';
const b = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox', '--hide-scrollbars'] });
const ctx = await b.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  reducedMotion: 'no-preference',
});
await ctx.route('**/*', (r) => {
  const u = r.request().url();
  if (u.startsWith(origin + '/') || /^(data|blob):/.test(u)) return r.continue();
  return r.abort();
});
const p = await ctx.newPage();
p.setDefaultTimeout(20000);
const extra = [];
p.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(origin + '/') && !/^(data|blob):/.test(u)) extra.push(u);
});

await p.goto(`${url}design-a2.html?asof=2026-11-23`, { waitUntil: 'networkidle' });
await p.waitForSelector("body[data-ready='1']");
await p.evaluate(() => window.scrollTo(0, 0));

let n = 0;
const fps = 12;
async function captureFor(ms) {
  const interval = 1000 / fps;
  const count = Math.max(1, Math.round(ms / interval));
  for (let i = 0; i < count; i++) {
    n += 1;
    await p.screenshot({ path: `${OUT}/${String(n).padStart(4, '0')}.png`, animations: 'allow', type: 'png' });
    await p.waitForTimeout(interval);
  }
}

await captureFor(1200);
await p.click(process.env.SAMPLE || '[data-ex="ups"]');
await p.waitForFunction(() => document.getElementById('chip-out')?.textContent.includes('UPS'));
await captureFor(1300);
await p.click('details.opt-more > summary'); await captureFor(600);
await p.click('.date-pick[data-date="yesterday"]');
await captureFor(1100);
await p.click('#go');
await p.waitForSelector("body[data-trail='run'], body[data-trail='done']");
await captureFor(1600);
await p.waitForSelector("body[data-trail='done']");
await p.evaluate(() => window.scrollTo(0, 0));
await captureFor(4000);

const note = await p.locator('#example-note').innerText();
const legal = (await p.locator("footer").innerText()).includes("Not legal advice.") ? "Not legal advice." : "";
const h1 = await p.locator('#h1-2').innerText();
await b.close();
close();
if (extra.length) console.error('offsite', extra);
console.log(JSON.stringify({ frames: n, note, legal, h1, out: OUT }));
if (legal !== 'Not legal advice.' || !/made-up example/.test(note)) process.exit(1);
