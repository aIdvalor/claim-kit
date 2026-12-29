import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/answer.js';
import { evaluate } from '../src/claim.js';
import { buildReport, encodeShare, decodeShare, inputFromShare, toSharePayload } from '../src/report.js';
import { addDays } from '../src/dates.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const ids = [...table.entities, ...table.contact_rows].map(e => e.id).concat('store');
const day = '2026-12-20', asOf = '2026-12-30';
const text = m => m ? m.subject + '\n' + m.body : '';

const variants = {
  none: { dateSource: 'guess', confirmedDeliveryScan: false, scanStatus: 'delivered' },
  scan: { dateSource: 'guess', confirmedDeliveryScan: true, scanStatus: 'delivered' },
  page: { deliveredDate: day, dateSource: 'page', confirmedDeliveryScan: true, scanStatus: 'delivered' },
  manual: { deliveredDate: day, dateSource: 'given', dateMeaning: 'unknown', confirmedDeliveryScan: false, scanStatus: 'delivered' },
  marked: { deliveredDate: day, dateSource: 'given', dateMeaning: 'delivered', confirmedDeliveryScan: false, scanStatus: 'delivered' },
  approx: { deliveredDate: '2026-12-27', dateSource: 'approx', dateMeaning: 'delivered', confirmedDeliveryScan: false, scanStatus: 'delivered' },
  approxScan: { deliveredDate: '2026-12-27', dateSource: 'approx', confirmedDeliveryScan: true, scanStatus: 'delivered' },
  guess: { deliveredDate: day, dateSource: 'guess', dateMeaning: 'delivered', confirmedDeliveryScan: false, scanStatus: 'delivered' },
};
const deliveredClaim = /(?:tracking shows[^.]*\bdeliver(?:ed|y on)|shows as delivered|shows it delivered|was delivered|delivered on|completed delivery)/i;
const signatureClaim = /signature (?:or release )?is recorded|with a signature recorded|signature(?: or release)? recorded\)/i;

for (const id of ids) {
  test(id + ': drafts follow the delivery evidence on main, v2 and shared reports', () => {
    for (const [variant, v] of Object.entries(variants)) for (const signature of [false, true]) for (const problem of ['missing', 'damaged']) {
      const i = { entityId: id, problem, signature, shippedDate: '2026-12-01', contactedSellerOn: day, ...v };
      const label = JSON.stringify({ id, variant, signature, problem });
      const a = answer(i, table, asOf);
      const confirmed = ['scan', 'page', 'marked', 'approxScan'].includes(variant);
      const dated = ['page', 'marked'].includes(variant);
      if (a.message && id !== 'ebay' && !(id === 'etsy' && problem === 'missing' && !(signature && a.h1.startsWith('Open an Etsy case')))) {
        const t = text(a.message);
        assert.equal(deliveredClaim.test(t), confirmed, label + ' ' + t);
        const hasDate = /(?:as delivered|shows it delivered|shows a delivery|was delivered) on December 20, 2026|delivered on December 20, 2026/.test(t);
        if (id === 'etsy' && problem === 'missing') assert.ok(!hasDate, label + ' ' + t);
        else assert.equal(hasDate, dated, label + ' ' + t);
        if (problem === 'damaged') {
          assert.doesNotMatch(t, /I have kept the item|can send photos/, label);
          assert.equal(a.tip, 'Keep the item and the box. Take photos before you send this.', label);
        }
        if (['approx', 'approxScan', 'guess'].includes(variant)) assert.doesNotMatch(a.message.body, /December 20, 2026|December 27, 2026/, label);
      }

      const report = buildReport(i, table, asOf);
      const decoded = decodeShare(encodeShare(report.share));
      assert.ok(decoded, label);
      const restored = answer({ ...inputFromShare(decoded), contactedSellerOn: day }, table, asOf);
      if (id !== 'ebay' && !(id === 'etsy' && problem === 'missing') ) {
        assert.deepEqual(restored.message, a.message, label + ' shared round trip');
      } else if (id === 'etsy' && problem === 'missing' && signature && a.message && a.h1.startsWith('Open an Etsy case')) {
        assert.equal(text(restored.message), text(a.message), label + ' Etsy signature shared');
      }

      const planInput = { ...i, looked: true };
      if (['ebay', 'etsy'].includes(id)) planInput.estimatedDeliveryDate = day;
      const v2 = evaluate(planInput, table, { asOf });
      if (v2.template && id !== 'ebay') {
        const t = text(v2.template);
        if (!(id === 'etsy' && !signature)) {
          if (!confirmed && problem !== 'damaged') assert.doesNotMatch(t, deliveredClaim, label + ' v2 ' + t);
          if (!signature) assert.doesNotMatch(t, signatureClaim, label + ' v2 ' + t);
          if (confirmed && problem !== 'damaged') assert.match(t, /delivered|Tracking shows a delivery/, label + ' v2 ' + t);
        }
        // The out-of-scope v2 wording about checking with neighbors remains.
      }
    }
  });
}

test('invariant: no draft claims delivery, signature or retained packaging without evidence', () => {
  let count = 0;
  const dates = [
    {}, { dateSource: 'guess' }, { deliveredDate: day, dateSource: 'guess' },
    { deliveredDate: day, dateSource: 'approx' }, { deliveredDate: day, dateSource: 'given', dateMeaning: 'unknown' },
    { deliveredDate: day, dateSource: 'given', dateMeaning: 'scheduled' },
  ];
  for (const id of ids) for (const d of dates) for (const scan of [
    {}, { scanStatus: 'delivered', deliveryScanConfirmed: false }, { scanStatus: 'in_transit' },
    { scanStatus: 'out_for_delivery' }, { scanStatus: 'pickup_hold' },
  ]) for (const signature of [false, true]) for (const problem of ['missing', 'damaged']) {
    for (const off of [-2, 10]) for (const refs of [{}, { tracking: 'TRACK123' }, { order: 'ORDER123' }, { tracking: 'TRACK123', order: 'ORDER123' }]) {
      const check = addDays(day, off);
      const i = { entityId: id, problem, signature, shippedDate: '2026-12-01', contactedSellerOn: day, ...d, ...scan, ...refs };
      const report = buildReport(i, table, check);
      const legacy = toSharePayload(i, check);
      const legacyCode = Buffer.from(JSON.stringify([1, id, legacy.carrierId, legacy.sellerId, problem, legacy.dateSource, legacy.expectedDateSource,
        legacy.deliveredDate, legacy.shippedDate, legacy.expectedDeliveryDate, check, legacy.scanStatus, signature ? 1 : 0])).toString('base64url');
      const old = decodeShare(legacyCode);
      assert.ok(old, 'old link opens');
      // Mirror the main page: eBay and existing Etsy drafts use their own scan flag.
      const fromPage = p => {
        const x = { ...inputFromShare(p), contactedSellerOn: day };
        if (id === 'ebay' || id === 'etsy') x.deliveryScanConfirmed = p.scanStatus === 'delivered' && p.dateSource === 'page';
        return x;
      };
      const drafts = [
        report.answer.message,
        answer(fromPage(decodeShare(encodeShare(report.share))), table, check).message,
        answer(fromPage(old), table, check).message,
      ];
      const v2input = { ...i, looked: true };
      if (['ebay', 'etsy'].includes(id)) v2input.estimatedDeliveryDate = day;
      drafts.push(evaluate(v2input, table, { asOf: check }).template);
      for (const m of drafts) {
        if (!m) continue;
        count++;
        const t = text(m), label = JSON.stringify({ i, check, t });
        assert.doesNotMatch(t, deliveredClaim, label);
        assert.doesNotMatch(t, /shows it as delivered|was delivered|shows a delivery/i, label);
        if (!signature) assert.doesNotMatch(t, signatureClaim, label);
        if (problem === 'damaged') assert.doesNotMatch(t, /kept the item|can send photos/, label);
        if (id !== 'ebay') assert.doesNotMatch(t, /item with[,.]| on \.| ,|undefined|null|\[delivered_date\]/, label);
      }
    }
  }
  assert.ok(count > 1000);
});

test('v2: explicit choice and labeled dates establish delivery; due dates stay due dates', () => {
  for (const id of ['usps', 'ups', 'fedex', 'amazon']) {
    const base = { entityId: id, looked: true, shippedDate: '2026-12-01', deliveredDate: day };
    const yes = evaluate({ ...base, scanStatus: 'delivered', signature: true }, table, { asOf });
    assert.match(text(yes.template), /delivered|Tracking shows a delivery/, id);
    assert.match(text(yes.template), /signature/, id);
  }
  const ups = evaluate({ entityId: 'ups', looked: true, deliveredDate: day, scanStatus: 'delivered', signature: true }, table, { asOf });
  assert.match(ups.template.body, /The scheduled delivery date was December 20, 2026\. Tracking shows it as delivered to \[delivery address\], and a signature or release is recorded\./);
  const amazon = evaluate({ entityId: 'amazon', looked: true, deliveredDate: day }, table, { asOf });
  assert.match(amazon.template.body, /shows as delivered on December 20, 2026/);
});
