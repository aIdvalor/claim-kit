import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, dateSensitive } from '../src/answer.js';
const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const asOf = '2026-11-23';
const A = i => answer(i, table, asOf);

test('answer: UPS ready, deadline from the delivered date, message filled with the number', () => {
  const a = A({ entityId: 'ups', deliveredDate: '2026-11-22', tracking: '1Z999AA10123456784' });
  assert.equal(a.kind, 'ready'); assert.equal(a.h1, 'File a UPS claim by Thu, Jan 21, 2027'); assert.equal(a.dateLine.usesDelivered, true);
  assert.match(a.message.body, /1Z999AA10123456784/); assert.equal(a.ics.date, '2027-01-21');
});
test('answer: Amazon 48h wait → "Wait until", message held, reminder on the wait date', () => {
  const a = A({ entityId: 'amazon', deliveredDate: '2026-11-22' });
  assert.equal(a.kind, 'wait'); assert.match(a.h1, /^Wait until Tue, Nov 24, 2026, then contact Amazon$/); assert.equal(a.held, '2026-11-24'); assert.equal(a.ics.date, '2026-11-24');
});
test('answer: USPS without a mailing date states the rule, never a date', () => {
  const a = A({ entityId: 'usps', deliveredDate: '2026-11-21' });
  assert.equal(a.kind, 'needs_shipped'); assert.equal(a.ics, null); assert.doesNotMatch(a.dateLine.text, /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun),/);
});
test('answer: USPS Missing Mail search opens 7 days from mailing (verified 2026-11-20)', () => {
  assert.equal(A({ entityId: 'usps', shippedDate: '2026-11-14', deliveredDate: '2026-11-21' }).kind, 'ready');
  const w = A({ entityId: 'usps', shippedDate: '2026-11-18', deliveredDate: '2026-11-21' });
  assert.equal(w.kind, 'wait'); assert.equal(w.held, '2026-11-25');
});
test('answer: eBay/Etsy → message the seller first, seller template', () => {
  for (const id of ['ebay', 'etsy']) {
    const a = A({ entityId: id, deliveredDate: '2026-11-21', order: '12-34567-89012' });
    assert.match(a.h1, /^Message the seller on/); assert.match(a.why, /seller first/); assert.ok(a.message);
  }
});
test('answer: Amazon 30-day window closes only from an expected delivery date', () => {
  const markedOnly = A({ entityId: 'amazon', deliveredDate: '2026-09-01' });
  assert.equal(markedOnly.kind, 'ready'); assert.equal(markedOnly.deadline ?? null, null); assert.match(markedOnly.dateLine.text, /expected delivery date/);
  const a = A({ entityId: 'amazon', expectedDeliveryDate: '2026-09-01', expectedDateSource: 'given' });
  assert.equal(a.kind, 'closed'); assert.equal(a.message, null);
});
test('answer: no row (Walmart, store) → no invented window', () => {
  // v3.1: Walmart now has a sourced contact row (wait only, verified 2026-11-23); still no deadline.
  for (const id of ['walmart', 'store']) { const a = A({ entityId: id, order: '#1043' }); assert.equal(a.dateLine.state, 'rule'); assert.equal(a.ics, null); assert.equal(a.deadline ?? null, null); }
  const s = A({ entityId: 'store', order: '#1043' }); assert.equal(s.kind, 'no_row'); assert.equal(s.source, null);
});
test('answer: damaged → window only where the row mentions damage', () => {
  assert.equal(A({ entityId: 'ups', problem: 'damaged', deliveredDate: '2026-11-21' }).dateLine.state, 'ready');
  const am = A({ entityId: 'amazon', problem: 'damaged', deliveredDate: '2026-11-21' });
  assert.equal(am.dateLine.state, 'rule'); assert.match(am.dateLine.text, /Check Amazon/); assert.match(am.message.body, /damaged/);
});
test('answer: not delivered yet → no claim advice', () => {
  assert.equal(A({ entityId: 'ups', scanStatus: 'out_for_delivery' }).kind, 'not_yet');
  assert.equal(A({ entityId: 'ups', scanStatus: 'pickup_hold' }).message, null);
});
test('guard: a guessed date flags only where it changes the advice', () => {
  assert.equal(dateSensitive({ entityId: 'amazon' }, table, asOf), true);
  assert.equal(dateSensitive({ entityId: 'ups' }, table, asOf), false);
});

test('answer: Amazon 30-day contact-by never uses marked-delivered plus 30', () => {
  const a = A({ entityId: 'amazon', deliveredDate: '2026-11-22' });
  assert.equal(a.kind, 'wait'); assert.equal(a.held, '2026-11-24'); assert.equal(a.deadline ?? null, null);
  assert.deepEqual(a.reminders.map(r => r.kind), ['contact']);
  assert.match(a.dateLine.text, /expected delivery date/);
  assert.doesNotMatch(a.h1 + a.dateLine.text, /Dec 22|December 22/);
  const withExp = A({ entityId: 'amazon', deliveredDate: '2026-11-22', expectedDeliveryDate: '2026-11-20', expectedDateSource: 'given' });
  assert.equal(withExp.deadline, '2026-12-20'); assert.match(withExp.dateLine.text, /Then contact by Sun, Dec 20, 2026/);
});
test('answer: eBay dated line is the 3/21 step-in rule, not estimated plus 30', () => {
  const r = A({ entityId: 'ebay' });
  assert.equal(r.dateLine.text, 'Message the seller within 30 days of the estimated or actual delivery date. If they don’t fix it, you can ask eBay to step in 3 business days later.');
  const a = A({ entityId: 'ebay', deliveredDate: '2026-11-21' });
  assert.equal(a.dateLine.text, 'No fix in 3 business days? You can ask eBay to step in for 21 business days after you reported it.');
  assert.doesNotMatch(a.dateLine.text, /step in by/);
});
test('answer: Etsy has its own case-window wording, not the eBay line', () => {
  const r = A({ entityId: 'etsy' });
  assert.match(r.dateLine.text, /Help with order first/);
  assert.doesNotMatch(r.dateLine.text, /step in 3 business days/);
  const a = A({ entityId: 'etsy', deliveredDate: '2026-11-21' });
  assert.match(a.dateLine.text, /If you message the seller today, you can open a case yourself from Sat, Nov 28, 2026/);
  assert.match(a.dateLine.text, /Last day Mon, Dec 21, 2026/);
});
test('answer: Walmart why and no-date lines drop shipping-order jargon', () => {
  const a = A({ entityId: 'walmart' });
  assert.equal(a.why, 'If a carrier shipped the package, Walmart asks you to wait 2 business days. If Walmart delivered it to your door, check the delivery photo, then chat.');
  assert.equal(a.dateLine.text, 'If a carrier shipped it, wait 2 business days after it’s marked delivered.');
});
test('answer: 2–3 days ago is approximate — rule plus by about, no calendar event', () => {
  const a = A({ entityId: 'ups', deliveredDate: '2026-11-20', dateSource: 'approx', tracking: '1Z999AA10123456784' });
  assert.equal(a.h1, 'File a UPS claim');
  assert.match(a.dateLine.text, /File within 60 days of the scheduled delivery date\. By about Tue, Jan 19, 2027\./);
  assert.equal(a.ics, null); assert.deepEqual(a.reminders, []); assert.equal(a.dateApprox, true);
  assert.doesNotMatch(a.message.body, /November 20, 2026/);
  const am = A({ entityId: 'amazon', deliveredDate: '2026-11-20', dateSource: 'approx' });
  assert.doesNotMatch(am.h1, / by | until /); assert.deepEqual(am.reminders, []);
});
