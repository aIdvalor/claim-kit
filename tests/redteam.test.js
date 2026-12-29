// v3.1: one or more tests per Perplexity red-team item (docs/perplexity-redteam-2026-11-23.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, answerKey, cleanDraft, route, dateLabel } from '../src/answer.js';
import { detect, detectNumber, mask } from '../src/detect.js';
import { buildIcs } from '../src/ics.js';
const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const appJs = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const asOf = '2026-11-23';
const A = i => answer(i, table, asOf);
const DOW = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun),/;

test('1: no auto-advance timer on paste or examples', () => {
  assert.doesNotMatch(appJs, /setTimeout\(go|450/);
});
test('2: guessed date → no exact deadline in H1, rule instead, no reminders', () => {
  for (const id of ['ups', 'amazon', 'ebay', 'etsy']) {
    const a = A({ entityId: id, deliveredDate: '2026-11-22', dateSource: 'guess', tracking: '1Z999AA10123456784', order: '12-34567-89012' });
    assert.equal(a.kind, 'rule', id); assert.doesNotMatch(a.h1, DOW, id); assert.equal(a.dateLine.state, 'rule', id);
    assert.doesNotMatch(a.dateLine.text, DOW, id); assert.deepEqual(a.reminders, [], id); assert.equal(a.ics, null, id);
    assert.doesNotMatch(a.message.body, /November 22/, id);
  }
  assert.equal(A({ entityId: 'ups', dateSource: 'guess' }).dateLine.text, 'File within 60 days of the scheduled delivery date.');
});
test('2: dates are labeled by meaning', () => {
  const by = id => dateLabel(table.entities.find(e => e.id === id));
  assert.equal(by('ups'), 'Scheduled delivery'); assert.equal(by('amazon'), 'Marked delivered'); assert.equal(by('ebay'), 'Estimated delivery');
  assert.match(A({ entityId: 'usps' }).dateLine.text, /after mailing/);
});
test('2: guessed damage date → no deadline, no reminder', () => {
  const a = A({ entityId: 'ups', problem: 'damaged', deliveredDate: '2026-11-21', dateSource: 'guess' });
  assert.equal(a.dateLine.state, 'rule'); assert.deepEqual(a.reminders, []);
});
test('3: who carried it is separate from who to contact', () => {
  assert.equal(route({ carrierId: 'ups' }), 'ups');
  assert.equal(route({ carrierId: 'ups', sellerId: 'amazon' }), 'amazon');
  assert.equal(route({ sellerId: 'store' }), 'store');
  assert.equal(route({}), 'store');
  const a = A({ entityId: 'amazon', carrierId: 'ups', sellerId: 'amazon', dateSource: 'guess' });
  assert.equal(a.carrier, 'UPS'); assert.equal(a.routeNote, 'UPS carried it. Start with Amazon.');
  assert.match(A({ entityId: 'ups', carrierId: 'ups' }).routeNote, /blocked recipient claims/);
  assert.match(A({ entityId: 'usps', carrierId: 'usps' }).routeNote, /original mailing receipt/);
  assert.match(A({ entityId: 'fedex', carrierId: 'fedex' }).routeNote, /missing-package report and a separate claim/);
});
test('3: order number only → a usable seller or marketplace draft', () => {
  for (const id of ['amazon', 'ebay', 'etsy', 'walmart', 'store']) {
    const a = A({ entityId: id, sellerId: id, carrierId: null, order: '1234567890', dateSource: 'guess' });
    assert.ok(a.message && /1234567890/.test(a.message.body), id); assert.equal(a.carrier, null, id);
    assert.doesNotMatch(a.message.body, /\[tracking number\]/, id);
  }
});
test('3: carrier notes are sourced and dated in entities.json', () => {
  for (const id of ['ups', 'usps', 'fedex']) {
    const n = table.entities.find(e => e.id === id).recipient_note;
    assert.match(n.source_url, /^https:\/\//); assert.equal(n.last_verified, '2026-11-23'); assert.ok(n.quote.length > 40);
  }
});
test('4: chip says "Matches … format · not verified"; extracted fields are masked', () => {
  assert.match(appJs, /Matches \$\{c\.label\}\$\{c\.type === 'order' \? ' order' : ''\} format · not verified/);
  assert.equal(mask('1Z999AA10123456784'), '••••6784'); assert.equal(mask('#1043'), '#1043');
  assert.match(html, /id="fields"/);
});
test('4: several numbers or several dates → choices, never the first', () => {
  const two = detect('UPS 1Z999AA10123456784\nReturn 1Z999AA10123456799\nDelivered Nov 20', { asOf });
  assert.equal(two.candidates.length, 0); assert.equal(two.numbers.length, 2); assert.equal(two.value, '');
  assert.equal(detect('UPS 1Z999AA10123456784\nReturn 1Z999AA10123456799', { asOf, pick: '1Z999AA10123456799' }).value, '1Z999AA10123456799');
  const dd = detect('Delivered Nov 20 to porch.\nDelivered Nov 21 to mailroom.\nUPS 1Z999AA10123456784', { asOf });
  assert.equal(dd.deliveredDate, null); assert.deepEqual(dd.deliveredDates, ['2026-11-20', '2026-11-21']);
});
test('5: damage never waits; photos advice is a separate line above the draft', () => {
  for (const id of ['amazon', 'walmart', 'ebay', 'ups', 'store']) {
    const a = A({ entityId: id, problem: 'damaged', deliveredDate: '2026-11-22' });
    assert.notEqual(a.kind, 'wait', id); assert.equal(a.held ?? null, null, id); assert.doesNotMatch(a.h1, /Wait/, id);
    assert.equal(a.tip, 'Keep the item and the box. Take photos before you send this.', id);
  }
  assert.ok(html.indexOf('id="tip"') < html.indexOf('id="msg-box"'));
});
test('5: Walmart 2 business days for shipping orders (verified 2026-11-23), missing only', () => {
  const w = table.contact_rows.find(r => r.id === 'walmart');
  assert.equal(w.missing_wait.shipping_orders_business_days, 2); assert.equal(w.last_verified, '2026-11-23'); assert.match(w.source_url, /^https:\/\/www\.walmart\.com\/help\//);
  const a = A({ entityId: 'walmart', deliveredDate: '2026-11-20', order: '2000123-45678901' }); // Fri + 2 business days = Tue
  assert.equal(a.kind, 'wait'); assert.equal(a.h1, 'Wait until Tue, Nov 24, 2026, then chat with Walmart'); assert.equal(a.ics.date, '2026-11-24');
  assert.equal(a.message.channel, 'Walmart’s “Chat with us”'); assert.equal(a.deadline ?? null, null);
  assert.equal(A({ entityId: 'walmart', deliveredDate: '2026-11-18' }).kind, 'ready');
  const r = A({ entityId: 'walmart', dateSource: 'guess' }); assert.equal(r.h1, 'Chat with Walmart'); assert.deepEqual(r.reminders, []);
});
test('6: every draft names a specific place to paste it', () => {
  const cases = [['usps', { shippedDate: '2026-11-14', deliveredDate: '2026-11-21' }], ['ups', {}], ['fedex', {}], ['amazon', {}], ['ebay', {}], ['etsy', {}], ['walmart', {}], ['store', {}]];
  for (const [id, x] of cases) { const a = A({ entityId: id, dateSource: 'guess', ...x }); assert.ok(a.message.channel && !/^the seller$/.test(a.message.channel), id); }
  assert.match(html, /Copies text only\. Nothing is sent\./);
  assert.match(appJs, /textContent = `Paste into: \$\{m\.channel\}`/);
  assert.doesNotMatch(appJs, /execCommand/); // "Copied" only on a real clipboard write
});
test('7: drafts leave out unknown dates and unchecked actions', () => {
  const all = [];
  for (const id of ['usps', 'ups', 'fedex', 'amazon', 'ebay', 'etsy', 'walmart', 'store']) for (const signature of [false, true]) {
    const a = A({ entityId: id, dateSource: 'guess', signature, tracking: id === 'amazon' ? undefined : 'X1' }); if (a.message) all.push([id, a.message.subject + '\n' + a.message.body]);
  }
  for (const [id, t] of all) {
    assert.doesNotMatch(t, /I have (checked|looked|verified)|I waited|\[(delivered|mailing|estimated delivery) date\]|what I have checked/, id);
    assert.doesNotMatch(t, / on \.| ,|\( ?\)/, id);
  }
  assert.equal(cleanDraft('I am writing about X, mailed on [mailing date]. Tracking shows it delivered on [delivered date] to Y.'), 'I am writing about X. Tracking shows it delivered to Y.');
});
test('7: known dates stay in the draft', () => {
  const a = A({ entityId: 'usps', shippedDate: '2026-11-14', deliveredDate: '2026-11-21', dateSource: 'page', scanStatus: 'delivered', tracking: '9400111899223344556677' });
  assert.match(a.message.body, /mailed on November 14, 2026/); assert.match(a.message.body, /delivered on November 21, 2026/);
});
test('8: split reminders, only with known dates, no number in titles', () => {
  const waitOnly = A({ entityId: 'amazon', deliveredDate: '2026-11-22', order: '112-1234567-1234567', tracking: 'TBA123456789012' });
  assert.deepEqual(waitOnly.reminders.map(r => r.kind), ['contact']); // no 30-day deadline from marked-delivered
  const a = A({ entityId: 'amazon', deliveredDate: '2026-11-22', expectedDeliveryDate: '2026-11-22', expectedDateSource: 'given', order: '112-1234567-1234567', tracking: 'TBA123456789012' });
  assert.deepEqual(a.reminders.map(r => r.kind), ['contact', 'deadline']);
  for (const r of a.reminders) assert.doesNotMatch(r.title, /\d{5,}|TBA|112-/);
  const u = A({ entityId: 'ups', deliveredDate: '2026-11-22', tracking: '1Z999AA10123456784' });
  assert.deepEqual(u.reminders.map(r => r.kind), ['deadline']); assert.doesNotMatch(u.reminders[0].title, /1Z/);
  const ics = buildIcs({ date: '2026-11-24', title: 'Contact Amazon about the missing package', alarm: 'PT9H', uid: 'claimkit-contact-20261124@local' });
  assert.match(ics, /TRIGGER:PT9H\r\n/); assert.match(ics, /UID:claimkit-contact-20261124@local/);
  assert.match(buildIcs({ date: '2026-12-22', title: 'x' }), /TRIGGER:-P2D\r\n/);
});
test('8: same advice with or without a date has the same key', () => {
  assert.equal(answerKey({ h1: 'File a UPS claim by Thu, Jan 21, 2027' }), answerKey({ h1: 'File a UPS claim' }));
});
const one = s => { const r = detectNumber(s); return r.sure ? r.candidates[0].id : r.candidates.map(c => c.id).join('|') || r.kind; };
test('9: UPS strong only for 1Z + 16; 12 digits, 9 digits and T + 10 are ambiguous', () => {
  assert.equal(one('1Z999AA10123456784'), 'ups');
  assert.equal(one('1Z999AA1012345678'), 'unknown');
  assert.equal(one('123456789012'), 'fedex|ups|ebay|store');
  assert.equal(one('T1234567890'), 'ups|store');
  assert.equal(one('123456789'), 'ups|store');
});
test('9: USPS: 93/94/95 strong; 92 asks what the label says; IMpb 420+ZIP is unwrapped', () => {
  assert.equal(one('9361289878700317633795'), 'usps');
  const r = detectNumber('9205590164917312751089'); assert.equal(r.sure, false); assert.equal(r.question, 'What does the label or order say?');
  assert.equal(detectNumber('420981019205590164917312751089').value, '9205590164917312751089');
});
test('9: international postal format is a candidate, eligibility not inferred', () => {
  const r = detectNumber('CP123456789DE'); assert.equal(r.sure, false); assert.equal(r.intl, true); assert.ok(r.candidates.some(c => c.id === 'store'));
  assert.equal(one('EA123456789US'), 'usps');
});
test('9: FedEx 15 digits is a hint, not proof', () => {
  assert.equal(detectNumber('123456789012345').sure, false);
});
test('9: Amazon and eBay shapes are hints; no seller or fulfillment inferred', () => {
  assert.equal(detectNumber('TBA123456789012').candidates[0].type, 'tracking');
  const a = A({ entityId: 'amazon', carrierId: 'amazon', tracking: 'TBA123456789012', dateSource: 'guess' });
  assert.doesNotMatch(a.why + a.routeNote, /fulfil|shipped by|sold by/i);
  assert.equal(detectNumber('12-34567-89012').candidates[0].id, 'ebay');
});
test('9: Walmart-like and #1234 → "Order number · store unknown" with a store picker', () => {
  for (const s of ['2000123-45678901', '200012345678901', '1234567890', '1234567890123', '#1043', 'Order #1043']) {
    const r = detectNumber(s); assert.equal(r.storeUnknown, true, s); assert.equal(r.sure, false, s); assert.equal(r.kind, 'order', s);
    assert.ok(r.candidates.some(c => c.id === 'walmart') && r.candidates.some(c => c.id === 'store'), s);
  }
  assert.match(appJs, /Order number · store unknown/);
});
