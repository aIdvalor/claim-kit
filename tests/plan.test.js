import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPlan, messageGate, countBlanks, shortDate } from '../src/plan.js';
import { evaluate } from '../src/claim.js';
import { buildIcs } from '../src/ics.js';
const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const usps = { entityId: 'usps', shippedDate: '2026-10-01', deliveredDate: '2026-10-20', scanStatus: 'delivered' };

test('plan: USPS open, H1 leads with date, ≤3 rows, verified days left', () => {
  const p = buildPlan(usps, table, '2026-11-16');
  assert.equal(p.h1, 'Contact USPS by Mon, Nov 30, 2026'); assert.equal(p.daysLeft, 14); assert.ok(p.rows.length <= 3);
  assert.ok(p.rows.some(r => /insurance claim/.test(r.text))); assert.ok(messageGate(p).ok);
});
test('plan: wait running blocks the message with one-line reason', () => {
  const p = buildPlan({ entityId: 'amazon', deliveredDate: '2026-11-19', scanStatus: 'delivered' }, table, '2026-11-20');
  assert.equal(p.kind, 'wait'); assert.match(p.h1, /^You can contact Amazon from Sat, Nov 21, 2026$/); assert.equal(p.sub, '1 day from now');
  assert.equal(messageGate(p).ok, false);
});
test('plan: closed window', () => {
  const p = buildPlan({ entityId: 'amazon', deliveredDate: '2026-09-10', scanStatus: 'delivered' }, table, '2026-11-20');
  assert.equal(p.kind, 'closed'); assert.equal(p.daysLeft, null); assert.equal(messageGate(p).ok, false);
});
test('plan: soft stops return no rows', () => {
  for (const scanStatus of ['in_transit', 'out_for_delivery', 'pickup_hold']) assert.equal(buildPlan({ ...usps, scanStatus }, table, '2026-11-16').rows.length, 0);
});
test('plan: claim wording only where the source says claim', () => {
  for (const id of ['amazon', 'ebay', 'etsy']) {
    const p = buildPlan({ entityId: id, deliveredDate: '2026-11-10', estimatedDeliveryDate: '2026-11-10', scanStatus: 'delivered' }, table, '2026-11-16');
    assert.ok(!p.rows.some(r => /claim/i.test(r.text)), id);
  }
});
test('plan: signature picks the signature template; UPS apartment adds release note', () => {
  assert.equal(buildPlan({ ...usps, signature: true }, table, '2026-11-16').out.template.id, 'usps-signature');
  const u = buildPlan({ entityId: 'ups', deliveredDate: '2026-11-01', scanStatus: 'delivered', destType: 'apartment' }, table, '2026-11-16');
  assert.ok(u.out.warnings.some(w => /apartment/.test(w)));
});
test('blanks counter', () => { assert.equal(countBlanks('Hi [your name], [tracking number]'), 2); assert.equal(countBlanks('none'), 0); });
test('ics: valid all-day event with CRLF and folded lines', () => {
  const s = buildIcs({ date: '2026-11-30', title: 'Deadline: contact USPS, about a missing package; test', description: 'x'.repeat(200), uid: 'u@local' });
  assert.match(s, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/); assert.match(s, /DTSTART;VALUE=DATE:20261130\r\nDTEND;VALUE=DATE:20261201\r\n/);
  assert.match(s, /SUMMARY:Deadline: contact USPS\\, about a missing package\\; test/); assert.ok(s.endsWith('END:VCALENDAR\r\n'));
  assert.ok(s.split('\r\n').every(l => l.length <= 75)); assert.throws(() => buildIcs({ date: 'bad', title: 'x' }));
});

test('shortDate always includes the year, including year-crossing deadlines', () => {
  assert.equal(shortDate('2027-01-21'), 'Thu, Jan 21, 2027');
  assert.equal(shortDate('2026-11-24', false), 'Nov 24, 2026');
  assert.equal(shortDate('2024-02-29'), 'Thu, Feb 29, 2024');
});

test('windows are inclusive of the deadline day', () => {
  // UPS: delivered 2026-11-22 → deadline 2027-01-21. Still open on that day; closed the day after.
  const open = evaluate({ entityId: 'ups', deliveredDate: '2026-11-22', looked: true, scanStatus: 'delivered' }, table, { asOf: '2027-01-21' });
  const closed = evaluate({ entityId: 'ups', deliveredDate: '2026-11-22', looked: true, scanStatus: 'delivered' }, table, { asOf: '2027-01-22' });
  assert.equal(open.outcome, 'ready');
  assert.equal(open.deadline, '2027-01-21');
  assert.equal(closed.outcome, 'closed');
});
