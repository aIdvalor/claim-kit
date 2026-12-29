import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { serve } from './serve.mjs';
import { encodeShare, toSharePayload } from '../../src/report.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const { url, close } = await serve(ROOT);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: 'reduce' });
  const external = [], errors = [];
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(url) || u.startsWith('blob:') || u.startsWith('data:')) return r.continue();
    if (!u.startsWith('https://us.i.posthog.com/')) external.push(u);
    return r.abort('blockedbyclient');
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  const open = async (asOf, extra = {}) => {
    const i = { entityId: 'etsy', sellerId: 'etsy', carrierId: 'usps', problem: 'missing', deliveredDate: '2027-01-08', dateSource: 'given', ...extra };
    await p.goto('about:blank');
    await p.goto(url + '#r=' + encodeShare(toSharePayload(i, asOf)), { waitUntil: 'networkidle' });
    await p.waitForSelector('body[data-ready="1"]');
  };

  // The reported example, entered through the main form.
  await p.goto(url + '?asof=2026-12-29', { waitUntil: 'networkidle' });
  await p.waitForSelector('body[data-ready="1"]');
  await p.fill('#paste', '9400111899223344556677');
  await p.click('details.opt-more > summary');
  await p.click('.date-pick[data-date="pick"]');
  await p.fill('#when', '2027-01-08');
  await p.click('#go');
  await p.waitForSelector('body[data-trail="done"]');
  await p.selectOption('#who', 'etsy');
  ok(await p.textContent('#h1-2') === 'Message the seller on Etsy now', 'exact example headline');
  ok(!(await p.textContent('#msg-to')).includes('You can send this from'), 'seller draft is not held');
  await p.click('#copy');
  const copied = await p.evaluate(() => navigator.clipboard.readText());
  ok(copied.includes('Could you please send me an update on its delivery?'), 'early seller draft copied now');
  ok(!/not received|late|missing|Open a case/i.test(copied), 'early draft does not claim loss or lateness');
  const ics = await p.evaluate(() => window.__ics);
  ok(ics.contact.includes('DTSTART;VALUE=DATE:20270115'), 'case reminder');
  ok(ics.deadline.includes('DTSTART;VALUE=DATE:20270207'), 'deadline reminder');
  ok((await p.textContent('#ics-contact')).includes('Etsy case'), 'case reminder label');
  ok(await p.isVisible('#tip') && (await p.textContent('#tip')) === 'Follow the date Etsy shows on your order.', 'order date instruction visible');
  ok((await p.locator('#src a').count()) === 2, 'both Etsy sources linked');

  await open('2026-12-29', { entityId: 'ebay', sellerId: 'ebay' });
  ok((await p.textContent('#h1-2')) === 'Wait until Fri, Jan 8, 2027, then Message the seller on eBay', 'eBay wait unchanged');
  ok((await p.textContent('#why')).includes('once the estimated or actual delivery date has passed'), 'eBay reason corrected');

  await open('2027-01-10', { scanStatus: 'in_transit' });
  ok((await p.textContent('#h1-2')) === 'Message the seller on Etsy now', 'in-transit Etsy seller contact');
  ok(!(await p.inputValue('#msg')).includes('Tracking shows the item as delivered'), 'in-transit draft');

  await open('2027-01-10', { dateSource: 'page', scanStatus: 'delivered' });
  ok((await p.inputValue('#msg')).includes('Tracking shows the item as delivered'), 'delivered draft');

  await open('2026-12-29', { problem: 'damaged' });
  ok((await p.textContent('#h1-2')) === 'Contact Etsy about the damage', 'damage contact now');

  await open('2027-02-08');
  ok(await p.isHidden('#msg-box'), 'closed case has no draft');

  await open('2027-01-11', { dateSource: 'approx' });
  ok(Object.keys(await p.evaluate(() => window.__ics)).length === 0, 'approximate date has no calendar reminder');

  // v2 still ships.
  async function choose(sel) { await p.locator(sel).check({ force: true }); }
  for (const buyer of ['etsy', 'ebay']) {
    await p.goto('about:blank');
    await p.goto(url + 'v2.html', { waitUntil: 'networkidle' });
    await p.waitForSelector('body[data-ready="1"]');
    await choose('input[name=buy][value=' + buyer + ']');
    await p.click('#primary');
    await choose('input[name=scan][value=in_transit]');
    if (buyer === 'ebay') {
      ok((await p.textContent('#primary')) === 'Start over', 'v2 eBay transit unchanged');
      await choose('input[name=scan][value=delivered]');
      await choose('input[name=sig][value=no]');
    }
    await p.click('#primary');
    await p.click('#change-today');
    await p.fill('#asof', '2026-12-29'); await p.dispatchEvent('#asof', 'change');
    await p.fill('#date-main', '2027-01-08'); await p.dispatchEvent('#date-main', 'change');
    if (buyer === 'ebay') {
      ok(await p.isDisabled('#primary'), 'v2 eBay future date rule unchanged');
      continue;
    }
    ok(await p.isEnabled('#primary'), 'v2 accepts future Etsy estimate');
    await p.click('#primary');
    ok((await p.textContent('#h-4')) === 'Message the seller on Etsy now', 'v2 headline');
    ok((await p.textContent('#plan-rows')).includes('Jan 15, 2027'), 'v2 case opening');
    const v2ics = (await p.getAttribute('#ics', 'data-ics')).replace(/\r\n /g, '');
    ok(v2ics.includes('Follow the date Etsy shows on your order'), 'v2 calendar instruction');
    await p.click('#primary');
    await p.click('#skip-checks');
    ok(await p.isVisible('#msg-ready'), 'v2 message available now');
    ok((await p.textContent('#msg-text')).includes('Could you please send me an update on its delivery?'), 'v2 early draft');
    await p.click('#primary');
    ok((await p.evaluate(() => window.__lastCopied || '')).includes('delivery update'), 'v2 copy');
  }
  ok(external.length === 0, 'no external requests: ' + external.join(', '));
  ok(errors.length === 0, 'no page errors: ' + errors.join(', '));
  console.log('etsy-wait: PASS · ' + checks + ' checks · PostHog blocked · 0 other non-local · 0 page errors');
} finally {
  await browser.close();
  close();
}
