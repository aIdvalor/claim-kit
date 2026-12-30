import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/answer.js';
import { evaluate } from '../src/claim.js';
import { buildPlan, messageGate } from '../src/plan.js';
import { buildReport, decodeShare, encodeShare, inputFromShare } from '../src/report.js';
import { buildIcs } from '../src/ics.js';
import { addDays } from '../src/dates.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const example = { entityId: 'etsy', sellerId: 'etsy', carrierId: 'usps', problem: 'missing', deliveredDate: '2027-01-08', dateSource: 'given' };
const A = (asOf, extra = {}, t = table) => answer({ ...example, ...extra }, t, asOf);
const core = extra => ({ ...example, deliveredDate: undefined, estimatedDeliveryDate: '2027-01-08', looked: true, ...extra });
const C = (asOf, extra = {}) => evaluate(core(extra), table, { asOf });
const text = m => m ? m.subject + '\n' + (m.body || '') : '';
const caseDraft = a => !!a.message && /^Open a case/.test(a.message.subject);

test('Etsy + USPS, estimated Jan 8, 2027, checked Dec 29, 2026: message the seller now', () => {
  const a = A('2026-12-29');
  assert.equal(a.kind, 'ready');
  assert.equal(a.h1, 'Message the seller on Etsy now');
  assert.match(a.why, /message the seller first through Help with order/);
  assert.match(a.why, /7 days after the maximum estimated delivery date and 48 hours/);
  assert.equal(a.dateLine.text, 'If you message the seller today, you can open a case yourself from Fri, Jan 15, 2027 · Last day Sun, Feb 7, 2027');
  assert.equal(a.tip, 'Follow the date Etsy shows on your order.');
  assert.equal(a.held, null);
  assert.equal(a.caseOpens, '2027-01-15');
  assert.equal(a.deadline, '2027-02-07');
  assert.equal(a.message.channel, 'Etsy’s “Help with order” message');
  assert.equal(a.message.subject, 'Help with order: delivery update, order [order number]');
  assert.match(a.message.body, /Could you please send me an update on its delivery\?/);
  assert.match(a.message.body, /The estimated delivery date is January 8, 2027\./);
  assert.doesNotMatch(text(a.message), /late|missing|not received|never arrived|was January/i);
  assert.deepEqual(a.reminders.map(r => [r.kind, r.date]), [['contact', '2027-01-15'], ['deadline', '2027-02-07']]);
  for (const r of a.reminders) {
    const ics = buildIcs(r).replace(/\r\n /g, '');
    assert.match(ics, /Follow the date Etsy shows on your order/);
  }
  const c = C('2026-12-29', { looked: false });
  assert.equal(c.outcome, 'contact_seller');
  assert.equal(c.template.when, 'delivery_update');
  const plan = buildPlan(core(), table, '2026-12-29');
  assert.equal(plan.h1, 'Message the seller on Etsy now');
  assert.equal(messageGate(plan).ok, true);
  const report = buildReport(example, table, '2026-12-29');
  assert.deepEqual(report.deadlines.map(d => d.date), ['2026-12-29', '2027-01-15', '2027-02-07']);
  const shared = decodeShare(encodeShare(report.share));
  assert.equal(answer(inputFromShare(shared), table, shared.asOf).h1, a.h1);
});

test('Etsy data records both sources, checked date, and the earlier deadline', () => {
  const e = table.entities.find(x => x.id === 'etsy');
  assert.equal(e.last_verified, '2026-12-29');
  assert.equal(e.non_delivery_case.checked_on, '2026-12-29');
  assert.equal(e.non_delivery_case.days_after_estimated_delivery, 7);
  assert.match(e.source_url, /How-to-Open-a-Case/);
  assert.match(e.non_delivery_case.source_url, /How-to-Resolve-a-Case-from-a-Buyer/);
  assert.equal(e.claim_window_days, 30);
  assert.equal(e.claim_window_anchor, 'estimated_delivery');
});

test('Etsy: seller not messaged can be messaged on every day before and after the estimate', () => {
  for (const day of ['2026-12-29', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-14', '2027-01-15', '2027-02-05', '2027-02-07']) {
    const a = A(day);
    assert.equal(a.h1, 'Message the seller on Etsy now', day);
    assert.ok(a.message, day);
    assert.equal(caseDraft(a), false, day);
    assert.equal(C(day).outcome, 'contact_seller', day);
    assert.doesNotMatch(text(a.message), /Open a case|would like to open/i, day);
    if (day > '2027-01-08') assert.match(a.message.body, /I have not received the item/, day);
    else assert.doesNotMatch(text(a.message), /not received|late|missing/i, day);
  }
});

test('Etsy: seven days and 48 hours must both pass; the later date governs', () => {
  const cases = [
    ['2026-12-29', '2027-01-15'],
    ['2027-01-08', '2027-01-15'],
    ['2027-01-13', '2027-01-15'],
    ['2027-01-14', '2027-01-16'],
    ['2027-01-20', '2027-01-22'],
    ['2027-02-05', '2027-02-07'],
  ];
  for (const [contactedSellerOn, opens] of cases) {
    for (let day = '2026-12-29'; day <= '2027-02-07'; day = addDays(day, 1)) {
      const a = A(day, { contactedSellerOn });
      const c = C(day, { contactedSellerOn });
      const label = 'contact ' + contactedSellerOn + ', checked ' + day;
      assert.equal(a.caseOpens, opens, label);
      assert.equal(c.outcome, day >= opens ? 'ready' : 'contact_seller', label);
      assert.equal(caseDraft(a), day >= opens, label);
      if (day < opens) {
        assert.notEqual(a.message.channel, 'Etsy’s case form', label);
        assert.doesNotMatch(a.h1, /Open an Etsy case/, label);
        assert.equal(a.held, null, label);
      } else {
        assert.deepEqual(a.reminders.map(r => r.kind), ['deadline'], label);
      }
      assert.equal(a.deadline, '2027-02-07', label);
    }
  }
});

test('Etsy: deadline is inclusive on Feb 7, 2027 and closed from Feb 8', () => {
  const last = A('2027-02-07', { contactedSellerOn: '2027-01-01' });
  assert.equal(caseDraft(last), true);
  for (const contactedSellerOn of [undefined, '2026-12-29', '2027-02-06']) {
    const a = A('2027-02-08', { contactedSellerOn });
    assert.equal(a.kind, 'closed');
    assert.equal(a.h1, 'Etsy’s deadline passed on Sun, Feb 7, 2027');
    assert.equal(a.message, null);
    assert.deepEqual(a.reminders, []);
    const report = buildReport({ ...example, contactedSellerOn }, table, '2027-02-08');
    assert.ok(report.deadlines.every(d => d.state === 'closed' && d.label !== 'Do now'));
  }
  for (const extra of [{}, { contactedSellerOn: '2027-02-06' }]) {
    const a = A('2027-02-06', extra);
    assert.equal(caseDraft(a), false);
    assert.match(a.dateLine.text, /ends after the deadline/);
    assert.deepEqual(a.reminders.map(r => r.kind), ['deadline']);
  }
});

test('Etsy: approximate and unknown dates never give an exact case date or a case draft', () => {
  for (const extra of [
    { deliveredDate: '2027-01-08', dateSource: 'approx' },
    { deliveredDate: '2027-01-08', dateSource: 'guess' },
    { deliveredDate: undefined, dateSource: 'guess' },
  ]) {
    for (const day of ['2027-01-07', '2027-01-11', '2027-01-20']) {
      for (const contactedSellerOn of [undefined, '2027-01-01']) {
        const a = A(day, { ...extra, contactedSellerOn });
        assert.equal(a.kind, 'rule');
        assert.equal(a.caseOpens ?? null, null);
        assert.equal(a.deadline ?? null, null);
        assert.deepEqual(a.reminders, []);
        assert.equal(a.ics, null);
        assert.ok(a.message);
        assert.equal(caseDraft(a), false);
        assert.doesNotMatch(a.h1 + text(a.message), /January 8|Jan 8|2027/);
        assert.match(a.dateLine.text, /Follow the date Etsy shows on your order/);
        assert.match(a.dateLine.text, /7 days/);
        if (extra.dateSource === 'guess') assert.doesNotMatch(a.dateLine.text, /2027/);
      }
    }
  }
  const closed = A('2027-02-08', { dateSource: 'approx' });
  assert.equal(closed.h1, 'Etsy’s deadline may have passed');
  assert.equal(caseDraft(closed), false); // An approximate date may leave a neutral seller message.
  assert.ok(closed.message);
  assert.deepEqual(closed.reminders, []);
});

test('Etsy: marked delivered and never arrived use different drafts but the same non-delivery wait', () => {
  for (const contactedSellerOn of [undefined, '2027-01-01']) {
    for (const day of ['2026-12-29', '2027-01-09', '2027-01-15']) {
      const marked = A(day, { scanStatus: 'delivered', contactedSellerOn });
      for (const scanStatus of ['in_transit', 'out_for_delivery']) {
        const transit = A(day, { scanStatus, contactedSellerOn });
        assert.ok(transit.message, scanStatus + ' ' + day);
        assert.equal(transit.caseOpens, marked.caseOpens);
        assert.equal(caseDraft(transit), caseDraft(marked));
        assert.doesNotMatch(text(transit.message), /Tracking shows.*delivered/);
      }
      if (day === '2026-12-29') assert.doesNotMatch(text(marked.message), /not received|late|missing/i);
      else assert.match(marked.message.body, /Tracking shows the item as delivered/);
      const unknown = A(day, { scanStatus: 'delivered', deliveryScanConfirmed: false, contactedSellerOn });
      assert.doesNotMatch(text(unknown.message), /Tracking shows.*delivered/);
    }
  }
  assert.equal(caseDraft(A('2027-01-14', { scanStatus: 'delivered', signature: true, contactedSellerOn: '2027-01-01' })), false);
  const signed = A('2027-01-15', { scanStatus: 'delivered', signature: true, contactedSellerOn: '2027-01-01' });
  assert.equal(caseDraft(signed), true);
  assert.match(signed.message.body, /signature is recorded/);
  assert.equal(A('2027-01-15', { scanStatus: 'pickup_hold' }).kind, 'not_yet');
  assert.equal(C('2027-01-15', { found: true }).outcome, 'found');
  const lateReport = buildReport(core({ deliveredDate: '2027-01-08', contactedSellerOn: '2027-01-01' }), table, '2027-01-15');
  assert.equal(lateReport.deadlines[1].date, '2027-01-15');
});

test('Etsy damaged items never wait and never get the non-delivery rule', () => {
  for (const day of ['2026-12-29', '2027-01-08', '2027-01-09', '2027-02-08']) {
    for (const extra of [{}, { dateSource: 'approx' }, { dateSource: 'guess', deliveredDate: undefined }]) {
      const a = A(day, { problem: 'damaged', ...extra });
      assert.equal(a.kind, 'damaged');
      assert.equal(a.h1, 'Contact Etsy about the damage');
      assert.equal(a.held ?? null, null);
      assert.equal(a.caseOpens, undefined);
      assert.match(a.message.body, /arrived damaged/);
      assert.doesNotMatch(JSON.stringify(a), /7 days/);
      assert.equal(a.dateLine.text, 'Check Etsy’s page for damage rules');
    }
  }
  for (const problem of ['damaged', 'not_as_described']) {
    const c = C('2027-01-09', { problem, contactedSellerOn: '2027-01-07' });
    assert.equal(c.outcome, 'ready');
    assert.equal(c.caseOpens, undefined);
  }
});

test('no zero-hours explanation appears for any entity, including zero or missing wait data', () => {
  const ids = [...table.entities, ...table.contact_rows].map(e => e.id).concat('store');
  for (const id of ids) {
    for (const value of ['original', 0, null, undefined]) {
      const t = structuredClone(table);
      for (const e of [...t.entities, ...t.contact_rows]) {
        if (e.id !== id || value === 'original') continue;
        if (value === undefined) delete e.wait_hours; else e.wait_hours = value;
      }
      for (const day of ['2026-12-29', '2027-01-07', '2027-01-08', '2027-01-09']) {
        const i = { ...example, entityId: id, shippedDate: '2027-01-01', expectedDeliveryDate: '2027-01-08', expectedDateSource: 'given' };
        for (const dateSource of ['given', 'approx', 'guess']) {
          const a = answer({ ...i, dateSource }, t, day);
          assert.doesNotMatch(JSON.stringify({ h1: a.h1, why: a.why, tip: a.tip, dateLine: a.dateLine, message: a.message }), /\b0 hours?\b|null hours|undefined hours/i, id + ' ' + value);
        }
      }
    }
  }
  const t = structuredClone(table);
  const ups = t.entities.find(e => e.id === 'ups');
  ups.wait_anchor = 'scheduled_delivery';
  for (const value of [0, null]) {
    ups.wait_hours = value;
    const a = answer({ entityId: 'ups', deliveredDate: '2027-01-08', dateSource: 'given' }, t, '2026-12-29');
    assert.equal(a.kind, 'wait');
    assert.match(a.why, /UPS’s process starts from the scheduled delivery date/);
  }
  for (const value of [0, null]) {
    const am = t.entities.find(e => e.id === 'amazon');
    am.wait_hours = value;
    const a = answer({ entityId: 'amazon', deliveredDate: '2027-01-08', dateSource: 'given' }, t, '2026-12-29');
    assert.doesNotMatch(a.why, /\b0 hours|null/);
    assert.match(a.why, /Amazon/);
  }
});

test('eBay keeps its original waiting, seller-contact, and escalation timeline', () => {
  const i = { entityId: 'ebay', carrierId: 'usps', deliveredDate: '2027-01-08', dateSource: 'given', scanStatus: 'delivered' };
  const before = answer(i, table, '2026-12-29');
  assert.equal(before.kind, 'wait');
  assert.equal(before.h1, 'Wait until Fri, Jan 8, 2027, then Message the seller on eBay');
  assert.equal(before.why, 'eBay lets you report an item that has not arrived once the estimated or actual delivery date has passed.');
  assert.equal(before.held, '2027-01-08');
  assert.equal(before.deadline, '2027-02-07');
  assert.deepEqual(before.reminders.map(r => r.date), ['2027-01-08', '2027-02-07']);
  const onDay = answer(i, table, '2027-01-08');
  assert.equal(onDay.h1, 'Message the seller on eBay now');
  assert.equal(onDay.dateLine.text, 'No fix in 3 business days? You can ask eBay to step in for 21 business days after you reported it.');
  const contacted = { ...i, contactedSellerOn: '2027-01-08' };
  assert.equal(answer(contacted, table, '2027-01-12').h1, 'Message the seller on eBay now');
  assert.equal(answer(contacted, table, '2027-01-13').h1, 'Ask eBay to step in');
  assert.equal(answer({ ...i, scanStatus: 'in_transit' }, table, '2027-01-09').kind, 'not_yet');
  const amazon = answer({ entityId: 'amazon', deliveredDate: '2027-01-08', dateSource: 'given' }, table, '2027-01-08');
  assert.equal(amazon.why, 'Amazon says a package can be marked delivered up to 48 hours before it arrives.');
});

test('published pages state the Etsy non-delivery rule and retain required privacy and legal text', () => {
  for (const f of ['../README.md', '../method.html', '../index.html']) {
    const s = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(s, /follow the date Etsy shows on your order/i, f);
    assert.match(s, /7 days|7 or more days/, f);
  }
  for (const f of ['../index.html', '../method.html', '../v2.html']) {
    assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /Not legal advice\./, f);
  }
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /The number never leaves this device\./);
});
