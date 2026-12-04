// copy-v3.md (Aristotle, 2026-11-23): swaps and keeps that survive the red-team changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/answer.js';
const src = readFileSync(new URL('../src/answer.js', import.meta.url), 'utf8') + readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const A = i => answer(i, table, '2026-11-23');

test('copy-v3: swapped strings are in the code', () => {
  for (const s of ['No tracking or order number in that text', 'This doesn’t look like a tracking or order number', 'More than one match',
    'The date changed the answer. Check the top line.', 'You can send this from ', 'blank${blanks === 1 ? \'\' : \'s\'} after you paste.',
    'handles missing deliveries, even when a carrier dropped it off.', 'USPS starts a Missing Mail search 7 days after mailing, insured or not.',
    'carried it and handles claims. The shipper can file too.', 'Pick it up, or ask the location to confirm it is still there.',
    'Tracking still shows it on the way. Come back after the expected delivery date.', 'page for damage rules',
    'Keep the item and the box. Take photos before you send this.', 'says a package can be marked delivered up to', 'Damaged package, ', 'Missing package, ',
    'Please let me know how to get a replacement or a refund, or what you need from me.'])
    assert.ok(src.includes(s), s);
});
test('copy-v3: retired strings are gone', () => {
  for (const s of ['Can’t find a number in that text', 'Not a format we know yet', 'Could be either', 'The date changed the advice', 'Ready to send from',
    'handles missing deliveries itself', 'USPS opens a Missing Mail', 'runs its own claims', 'Collect it, or ask', 'Check back after the delivery day',
    'Damage rules: check', 'Keep the item and the box, and take photos', 'can show delivered up to', 'Damaged delivery,', 'Missing delivery,', 'Please send a replacement or a refund', 'Guessing it said delivered'])
    assert.ok(!src.includes(s), s);
});
test('copy-v3: keeps', () => {
  assert.match(A({ entityId: 'ebay' }).why, /^eBay asks you to message the seller first, then wait 3 business days before it steps in\.$/);
  assert.equal(A({ entityId: 'store', order: '#1' }).dateLine.text, 'No deadline on file. Check the store’s help page.');
  assert.equal(A({ entityId: 'store', order: '#1' }).why, 'We don’t have the store’s rules on file. The store sold it, so start there.');
  assert.match(A({ entityId: 'store', problem: 'damaged', order: '#1' }).message.body, /I have kept the item and the packaging, and I can send photos\.\n\nPlease let me know how to get a replacement or a refund\./);
  assert.match(html, /· Not legal advice\.<\/footer>/); assert.doesNotMatch(html + src, /premium|upgrade|paid plan|pricing/i);
});

test('copy-v3.1: Aristotle must-fix strings and nits', () => {
  assert.match(A({ entityId: 'amazon' }).dateLine.text, /Contact within 30 days of the expected delivery date/);
  assert.equal(A({ entityId: 'usps' }).dateLine.text, 'A Missing Mail search can start 7 days after mailing. For most insured mail, file the claim between 15 and 60 days after mailing.');
  const src = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.match(src, /This depends on that date\. Set it to see the exact deadline\./);
  assert.match(src, /No official page on file for this one\./);
  assert.doesNotMatch(src, /for this one yet\./);
  assert.match(html, /Date from the tracking page or order/);
  assert.doesNotMatch(html, /When did it say delivered/);
});
