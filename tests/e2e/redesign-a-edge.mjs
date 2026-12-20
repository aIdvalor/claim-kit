// redesign-dec7, direction A only: interaction notes from the cross-check.
// Keyboard pass with focus indication, live-region announcements, no timed trail + focus move, failed copy,
// ambiguous / empty / unrecognised paste, the pasted number never in a URL, share link or issue link, one legal line,
// Copy inside the viewport at 390 and 1440. Usage: node tests/e2e/redesign-a-edge.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const here = path.dirname(fileURLToPath(import.meta.url)); const root = path.resolve(here, '../..');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.woff2':'font/woff2' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let fails = 0; const log = [];
const ok = (c, m) => { if (!c) fails++; log.push((c ? 'ok   ' : 'FAIL ') + m); };
async function open(vp) {
  const c = await browser.newContext({ viewport: vp, bypassCSP: false }); c.outside = [];
  await c.route('**/*', rt => { const u = rt.request().url(); if (u.startsWith(base) || u.startsWith('data:')) return rt.continue(); c.outside.push(u); return rt.abort(); });
  const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('requestfailed', () => {});
  await p.addInitScript(() => { window.__live = []; window.__copied = [];
    document.addEventListener('DOMContentLoaded', () => { const l = document.getElementById('live'); if (l) new MutationObserver(() => { const t = l.textContent.trim(); if (t) window.__live.push(t); }).observe(l, { childList: true, characterData: true, subtree: true }); });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied.push(t); if (window.__failCopy) throw new Error('blocked'); }, readText: async () => '' } }); });
  await p.goto(base + 'design-a.html?asof=2026-11-23', { waitUntil: 'networkidle' }); await p.waitForTimeout(900); return [c, p];
}
const live = p => p.evaluate(() => window.__live.slice());
const SAMPLE = '1Z999AA10123456784';

// ---- desktop: keyboard pass ----
{
  const [c, p] = await open({ width: 1440, height: 900 });
  const seq = [];
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press('Tab');
    seq.push(await p.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
      const ring = (parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none') || (cs.boxShadow && cs.boxShadow !== 'none');
      return { el: (e.id ? '#' + e.id : e.tagName.toLowerCase()) + ' “' + (e.getAttribute('aria-label') || e.textContent || e.value || '').trim().slice(0, 28) + '”', ring, vis: r.width > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 }; }));
  }
  log.push('info 1440 tab order: ' + seq.map(s => s.el).join(' → '));
  ok(seq.every(s => s.ring), `1440 every one of the first 12 Tab stops shows a focus ring (${seq.filter(s => !s.ring).map(s => s.el).join(', ') || 'all'})`);
  ok(seq.every(s => s.vis), '1440 every Tab stop stays inside the viewport (no focus lost off-screen)');
  ok(seq.some(s => s.el.startsWith('#paste')), '1440 the paste box is reachable by Tab');
  // type and submit from the keyboard
  await p.focus('#paste'); await p.keyboard.type(SAMPLE); await p.waitForTimeout(250);
  const chip = (await p.textContent('#chip-out')).trim(); log.push(`info chip after typing: “${chip}”`);
  await p.keyboard.press('Enter'); await p.waitForTimeout(250);
  ok(await p.isVisible('#s2'), '1440 Enter in the paste box submits; answer is visible within 250ms (no timed trail)');
  ok(await p.evaluate(() => document.body.dataset.trail !== 'run' && document.activeElement && document.activeElement.id === 'h1-2'), '1440 focus moves to the answer heading, stable result');
  const L = await live(p); log.push('info live announcements: ' + JSON.stringify(L));
  ok(L.length > 0, '1440 the live region announced the result');
  // one legal line, one filled button
  const legal = await p.evaluate(() => (document.body.innerText.match(/Not legal advice/g) || []).length);
  ok(legal === 1, `1440 “Not legal advice” appears once on screen (${legal})`);
  const filled = await p.evaluate(() => [...document.querySelectorAll('#s2 button, #s2 a.btn, #s2 .btn')].filter(e => e.offsetParent && getComputedStyle(e).backgroundColor === 'rgb(0, 102, 204)' || [...[e]].some(x => x.offsetParent && /btn-primary|primary/.test(x.className))).map(e => e.id || e.textContent.trim().slice(0, 20)));
  log.push('info filled/primary buttons on the answer: ' + JSON.stringify(filled));
  ok(filled.length <= 1 && (filled[0] === 'copy' || !filled.length), `1440 Copy message is the only filled button (${filled.join(',')})`);
  const copyBox = await p.evaluate(() => { const r = document.getElementById('copy').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; });
  ok(copyBox[1] <= copyBox[2], `1440 Copy is inside the viewport (${copyBox[1]} of ${copyBox[2]})`);
  // number never in URL / share / issue link
  const urls = await p.evaluate(() => ({ href: location.href, hash: location.hash, links: [...document.querySelectorAll('a[href]')].map(a => a.href) }));
  ok(![urls.href, ...urls.links].some(u => u.includes(SAMPLE)), 'pasted number is not in the page URL or in any link on the page (including the issue link)');
  await p.click('#share').catch(() => {}); await p.waitForTimeout(250);
  const copied = await p.evaluate(() => window.__copied.slice());
  ok(!copied.some(t => /^https?:/.test(t) && t.includes(SAMPLE)), `share link carries no tracking number (${copied.filter(t => /^https?:/.test(t)).map(t => t.replace(/^(.{70}).*/, '$1…')).join('|') || 'none copied'})`);
  ok(c.outside.length === 0, `no outside requests (${c.outside.length})`); ok(!p.errs.length, 'no page errors ' + p.errs.join(';'));
  // failed copy
  await p.evaluate(() => { window.__failCopy = true; window.__live.length = 0; }); await p.click('#copy'); await p.waitForTimeout(300);
  const fc = { label: (await p.textContent('#copy-label')).trim(), note: (await p.textContent('#copy-note')).trim() };
  ok(/selected/i.test(fc.label) && /blocked|Ctrl/i.test(fc.note), `failed copy: label “${fc.label}”, note “${fc.note}”`);
  log.push('info live on failed copy: ' + JSON.stringify(await live(p)));
  await p.evaluate(() => { window.__failCopy = false; window.__live.length = 0; }); await p.click('#copy'); await p.waitForTimeout(300);
  ok(/copied/i.test((await p.textContent('#copy-label')).trim()), 'successful copy reads “Copied”'); log.push('info live on copy: ' + JSON.stringify(await live(p)));
  await c.close();
}
// ---- paste edge cases ----
for (const [name, text, expect] of [['empty submit', '', /./], ['two numbers on separate lines', `${SAMPLE}\n9400111899223100001234`, /./], ['unrecognised text', 'hello there', /./], ['two numbers in one sentence', `${SAMPLE} and 9400111899223100001234`, /./]]) {
  const [c, p] = await open({ width: 390, height: 844 });
  if (text) await p.fill('#paste', text); await p.waitForTimeout(250);
  const before = (await p.textContent('#chip-out')).trim() + ' | ' + (await p.textContent('#paste-help')).trim();
  await p.click('#go'); await p.waitForTimeout(500);
  const s2 = await p.isVisible('#s2'); const after = (await p.textContent('#chip-out')).trim() + ' | ' + (await p.textContent('#paste-help')).trim();
  log.push(`info ${name}: s2=${s2}; before “${before}”; after “${after}”; live ${JSON.stringify(await live(p))}`);
  ok(!p.errs.length, `${name}: no page error`);
  ok(s2 || /\S{4}/.test(after.replace('|', '')) , `${name}: either an answer or a visible plain message`);
  await c.close();
}
// ---- 390 ----
{
  const [c, p] = await open({ width: 390, height: 844 });
  const go = await p.evaluate(() => { const r = document.getElementById('go').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; });
  ok(go[1] <= 844, `390 primary action “See who to contact” is on the first screen without scrolling (bottom ${go[1]} of 844)`);
  await p.click('[data-ex=ups]:visible'); await p.click('#go'); await p.waitForTimeout(400);
  const cp = await p.evaluate(() => { const r = document.getElementById('copy').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; });
  ok(cp[1] <= 844, `390 Copy message is inside the first answer screen (bottom ${cp[1]} of 844)`);
  const legal = await p.evaluate(() => (document.body.innerText.match(/Not legal advice/g) || []).length); ok(legal === 1, `390 “Not legal advice” once (${legal})`);
  ok(await p.isVisible('#example-note'), '390 sample pill shown on the answer');
  await c.close();
}
// ---- reduced motion ----
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }); const p = await c.newPage(); await p.goto(base + 'design-a.html?asof=2026-11-23', { waitUntil: 'networkidle' });
  const anim = await p.evaluate(() => [...document.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01; }).length);
  ok(anim === 0, `reduced motion: no running animations (${anim})`); await c.close();
}
await browser.close(); server.close();
console.log(log.join('\n')); console.log(fails ? `\n${fails} FAIL` : '\nall pass'); process.exit(fails ? 1 : 0);
