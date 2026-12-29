import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { serve } from './serve.mjs';
import { buildReport, encodeShare, decodeShare } from '../../src/report.js';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const table = JSON.parse(readFileSync(join(ROOT, 'data/entities.json')));
const { url, close } = await serve(ROOT);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--host-resolver-rules=MAP *posthog.com ~NOTFOUND'] });
const asOf = '2026-12-29';
const data = {
  usps: ['USPS', '9400111899223344556677', '9400111899223344556688'],
  ups: ['UPS', '1Z999AA10123456784', '1Z999AA10123456785'],
  fedex: ['FedEx', '123456789012', '123456789013'],
};
const claim = /Tracking shows[^.]*\bdelivered\b|shows it delivered|shows as delivered/i;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const errors = [];
const contexts = [];

try {
  for (const [width, height] of [[1280, 1000], [390, 844], [320, 720]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
    contexts.push(ctx);
    await ctx.route('**/*', r => {
      const u = r.request().url();
      return u.startsWith(url) || u.startsWith('blob:') || u.startsWith('data:') ? r.continue() : r.abort('blockedbyclient');
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errors.push(e.message));
    const ready = async () => p.waitForSelector('body[data-screen="2"][data-trail="done"]');
    const go = async (u = url + '?asof=' + asOf) => {
      await p.goto('about:blank'); await p.goto(u, { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('body[data-ready="1"]');
    };
    const submit = async (text, id = 'usps', problem = 'missing', fresh = false) => {
      if (fresh) await go();
      await p.fill('#paste', text);
      if (problem === 'damaged') {
        await p.locator('details.opt-more').evaluate(d => d.open = true);
        await p.check('input[name=prob][value=damaged]', { force: true });
      }
      if (id === 'fedex' && /^\d{12}$/.test(text)) {
        await p.locator('#choose-chips button').filter({ hasText: /^FedEx$/ }).click();
      } else await p.click('#go');
      await ready();
    };
    const radio = v => p.locator('input[name=delivery-reply][value="' + v + '"]');
    const choose = async v => p.locator('.delivery-choices label').filter({ has: radio(v) }).click();
    const selected = async () => p.locator('input[name=delivery-reply]:checked').evaluateAll(ns => ns.map(n => n.value));
    const draft = async () => await p.isHidden('#msg-box') ? null : p.inputValue('#msg');
    const shown = () => p.isVisible('#delivery-question');
    const advice = () => p.evaluate(() => ({
      h1: document.querySelector('#h1-2').textContent,
      why: document.querySelector('#why').textContent,
      date: document.querySelector('#date-text').textContent,
      next: document.querySelector('#next').textContent,
      deadlines: document.querySelector('#deadlines').textContent,
      flag: document.querySelector('#flag').hidden ? null : document.querySelector('#flag').textContent,
      to: document.querySelector('#msg-box').hidden ? null : document.querySelector('#msg-to').textContent,
    }));
    const back = async () => { await p.click('#back'); await p.waitForSelector('#s1:not([hidden])'); };
    const edit = async (selector, value) => {
      await p.locator('#details-edit').evaluate(d => d.open = true);
      await p.selectOption(selector, value);
    };

    for (const [id, [name, number, other]] of Object.entries(data)) {
      const label = width + ' ' + id + ': ';
      await submit(number, id, 'missing', true);
      ok(await shown(), label + 'question shown');
      eq(await selected(), [], label + 'unanswered by default');
      ok(await p.getByRole('group', { name: /Does tracking say delivered\?/ }).isVisible(), label + 'accessible group');
      const neutral = await draft(), initialAdvice = await advice();
      ok(neutral && /I have not received/.test(neutral) && !claim.test(neutral), label + 'neutral result without answering');

      await choose('yes');
      const yes = await draft();
      ok(claim.test(yes) && /I have not received/.test(yes), label + 'yes updates immediately');
      ok(!/delivered on/.test(yes), label + 'no invented date');
      eq(await advice(), initialAdvice, label + 'advice unchanged for yes');
      await p.click('#copy');
      eq(await p.evaluate(() => navigator.clipboard.readText()), yes, label + 'copies updated draft');
      const yesLink = await p.evaluate(() => window.__share);
      eq(decodeShare(new URL(yesLink).hash.slice(3)).deliveryReply, 'yes', label + 'yes shared');
      ok(!Buffer.from(new URL(yesLink).hash.slice(3), 'base64url').toString().includes(number), label + 'share excludes number');

      for (const v of ['no', 'unsure']) {
        await choose(v);
        eq(await draft(), neutral, label + v + ' neutral');
        eq(await advice(), initialAdvice, label + v + ' advice');
      }

      await radio('unsure').focus();
      await p.keyboard.press('ArrowUp');
      eq(await selected(), ['no'], label + 'keyboard changes selection');
      await p.keyboard.press('ArrowUp');
      eq(await selected(), ['yes'], label + 'keyboard selects yes');
      ok(await radio('yes').evaluate(n => n === document.activeElement), label + 'focus retained');
      ok(await radio('yes').evaluate(n => getComputedStyle(n.parentElement).outlineStyle !== 'none'), label + 'visible focus');
      eq(await draft(), yes, label + 'keyboard updates draft');
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + 'no horizontal overflow');
      ok(await p.evaluate(() => {
        const q = document.querySelector('#delivery-question').getBoundingClientRect();
        const h = document.querySelector('#h1-2').getBoundingClientRect();
        const d = document.querySelector('#date-text').getBoundingClientRect();
        const m = document.querySelector('#msg').getBoundingClientRect();
        return q.top >= h.bottom && q.top >= d.bottom && q.bottom <= m.top;
      }), label + 'question is after the answer and above the draft');
      ok(await p.locator('.delivery-choices label').evaluateAll(ns => ns.every(n => n.scrollWidth <= n.clientWidth + 1)), label + 'choices fit');

      // Reload preserves an explicitly shared Yes, and the answer remains editable.
      await go(yesLink);
      ok(await shown(), label + 'shared yes shows question');
      eq(await selected(), ['yes'], label + 'shared yes restored');
      ok(claim.test(await draft()), label + 'shared yes draft');
      await choose('no');
      ok(!claim.test(await draft()), label + 'shared answer editable');
      const noLink = await p.evaluate(() => window.__share);
      await go(noLink);
      ok(!claim.test(await draft()), label + 'shared no is neutral');

      const i = { entityId: id, carrierId: id, sellerId: null, problem: 'missing', dateSource: 'guess', scanStatus: 'delivered', confirmedDeliveryScan: false };
      await go();
      await submit(number, id);
      const unansweredLink = await p.evaluate(() => window.__share);
      await go(unansweredLink);
      eq(await selected(), [], label + 'shared unanswered');
      ok(await shown() && !claim.test(await draft()), label + 'shared unanswered neutral');

      const legacy = encodeShare(buildReport(i, table, asOf).share);
      for (const length of [13, 14]) {
        const a = JSON.parse(Buffer.from(legacy, 'base64url')).slice(0, length);
        await go(url + '#r=' + Buffer.from(JSON.stringify(a)).toString('base64url'));
        await ready();
        ok(!(await shown()), label + 'old link keeps previous behavior');
        ok((await draft()) && !claim.test(await draft()), label + 'old link neutral');
      }

      // Back without changing anything keeps the same package's answer.
      await submit(number, id, 'missing', true);
      await choose('yes');
      await back(); await p.click('#go');
      if (id === 'fedex') await p.locator('#choose-chips button').filter({ hasText: /^FedEx$/ }).click();
      await ready();
      eq(await selected(), ['yes'], label + 'unchanged input keeps answer');

      // Changing the number and changing it back must not restore the old answer.
      await choose('yes'); await back();
      await p.fill('#paste', other); await p.fill('#paste', number);
      await submit(number, id);
      eq(await selected(), [], label + 'editing clears answer');
      ok(!claim.test(await draft()), label + 'edited draft neutral');
      await choose('yes'); await back(); await submit(other, id);
      eq(await selected(), [], label + 'new number unanswered');

      const nextCarrier = id === 'usps' ? 'ups' : 'usps';
      await choose('yes'); await edit('#carrier', nextCarrier);
      eq(await selected(), [], label + 'carrier change clears');
      ok(!claim.test(await draft()), label + 'carrier change neutral');
      await edit('#carrier', id);
      eq(await selected(), [], label + 'carrier change back stays clear');
      await edit('#carrier', 'amazon');
      ok(!(await shown()), label + 'Amazon carrier hides question');
      await edit('#carrier', id);

      await choose('yes'); await edit('#prob2', 'damaged');
      ok(!(await shown()), label + 'damaged hides question');
      await edit('#prob2', 'missing');
      eq(await selected(), [], label + 'damaged clears answer');

      for (const seller of ['etsy', 'ebay', 'amazon', 'walmart']) {
        if (width !== 1280 && seller !== 'amazon') continue;
        await choose('yes'); await p.selectOption('#who', seller);
        ok(!(await shown()), label + seller + ' hides question');
        ok(!claim.test((await draft()) || ''), label + seller + ' does not inherit yes');
        await p.selectOption('#who', '');
        eq(await selected(), [], label + seller + ' clears answer');
      }

      await submit(number, id, 'damaged', true);
      ok(!(await shown()), label + 'initial damaged hidden');

      for (const status of ['Delivered', 'Delivered on December 20, 2026', 'In transit', 'Out for delivery', 'Available for pickup', 'Accepted at origin facility']) {
        await submit(number, id, 'missing', true);
        await choose('yes'); await back();
        const pageText = name + ' Tracking\n' + number + '\n' + status;
        await submit(pageText, id);
        ok(!(await shown()), label + status + ' pasted page controls the status');
        const actual = await draft();
        const actualAdvice = await advice();
        await submit(pageText, id, 'missing', true);
        eq(await draft(), actual, label + status + ' pasted draft unchanged');
        eq(await advice(), actualAdvice, label + status + ' pasted advice unchanged');
        if (['In transit', 'Out for delivery', 'Available for pickup'].includes(status)) eq(actual, null, label + status + ' no draft');
        else eq(claim.test(actual), status.startsWith('Delivered'), label + status + ' pasted status');
        await go(await p.evaluate(() => window.__share));
        ok(!(await shown()), label + status + ' shared pasted page hidden');
      }

      await submit(number, id, 'missing', true);
      await choose('yes');
      await Promise.all([p.waitForNavigation(), p.click('#another')]);
      await p.waitForSelector('body[data-ready="1"]');
      eq(await p.inputValue('#paste'), '', label + 'start over clears input');
      await submit(number, id);
      eq(await selected(), [], label + 'start over unanswered');
      eq(await draft(), neutral, label + 'start over neutral');
      const body = await p.textContent('body');
      ok(body.includes('Not legal advice.') && body.includes('The number never leaves this device.'), label + 'privacy and disclaimer');
    }

    await submit('112-1234567-1234567', 'amazon', 'missing', true);
    ok(!(await shown()), 'order number hides question');
    await edit('#carrier', 'usps');
    ok(!(await shown()), 'carrier added to order still hides question');

    if (width !== 320) {
      await submit(data.usps[1], 'usps', 'missing', true);
      await choose('yes');
      await p.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
      const violations = await p.evaluate(async () => {
        const r = await axe.run(document.querySelector('#delivery-question'));
        return r.violations.map(v => v.id + ': ' + v.help);
      });
      eq(violations, [], width + ' accessibility');
    }
    eq(await p.evaluate(() => localStorage.length + sessionStorage.length), 0, 'no browser storage');
    await ctx.close();
  }
  eq(errors, [], 'page errors');
  console.log('delivery-question: PASS · ' + checks + ' checks');
} finally {
  await browser.close();
  close();
}
