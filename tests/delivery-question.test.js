import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/answer.js';
import { detect } from '../src/detect.js';
import { canAskDelivery, deliveryContext, saveDeliveryReply, currentDeliveryReply } from '../src/delivery-draft.js';
import { buildReport, encodeShare, decodeShare, inputFromShare, toSharePayload } from '../src/report.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const asOf = '2026-12-29';
const numbers = { usps: '9400111899223344556677', ups: '1Z999AA10123456784', fedex: '123456789012' };
const entity = id => table.entities.find(e => e.id === id);
const claim = /Tracking shows[^.]*\bdelivered\b|shows it delivered|shows as delivered/i;
const base = id => ({ entityId: id, carrierId: id, sellerId: null, problem: 'missing', tracking: numbers[id],
  dateSource: 'guess', scanStatus: 'delivered', confirmedDeliveryScan: false, dateMeaning: 'unknown', trackingOnly: true });
const withoutMessage = a => { const { message, ...rest } = a; return rest; };
const rawCode = code => JSON.parse(Buffer.from(code, 'base64url').toString());
const codeOf = a => Buffer.from(JSON.stringify(a)).toString('base64url');

for (const id of Object.keys(numbers)) {
  for (const [label, reply] of [['Yes', 'yes'], ['No', 'no'], ['Not sure', 'unsure'], ['unanswered', undefined]]) {
    test(id + ': delivery question ' + label, () => {
      const dates = [
        {},
        { shippedDate: '2026-12-01' },
        { shippedDate: '2026-12-28' },
        { deliveredDate: '2026-12-20', dateSource: 'given', dateMeaning: 'unknown' },
        { deliveredDate: '2026-12-26', dateSource: 'approx' },
        { shippedDate: '2024-01-01', deliveredDate: '2024-01-05', dateSource: 'given' },
      ];
      for (const d of dates) {
        const before = { ...base(id), ...d };
        const i = reply === undefined ? { ...before } : { ...before, deliveryReply: reply };
        const frozen = structuredClone(i);
        assert.equal(canAskDelivery(entity(id), i), true);
        const a = answer(i, table, asOf), original = answer(before, table, asOf);
        assert.deepEqual(withoutMessage(a), withoutMessage(original), 'advice stays the same');
        assert.deepEqual(i, frozen, 'input is not changed');
        const r = buildReport(i, table, asOf), old = buildReport(before, table, asOf);
        for (const k of ['headline', 'next', 'deadlines', 'why', 'kind']) assert.deepEqual(r[k], old[k], k);
        if (a.message) {
          if (reply === 'yes') {
            const lead = id === 'usps' ? 'USPS Tracking' : 'Tracking';
            assert.ok(a.message.body.includes(lead + ' shows it as delivered to [delivery address].'), a.message.body);
            assert.match(a.message.body, /I have not received the (item|package)\./);
            assert.doesNotMatch(a.message.body, /delivered on|signature is recorded/i);
            if (d.deliveredDate) assert.ok(!a.message.body.includes('December 20, 2026') && !a.message.body.includes('December 26, 2026'));
          } else assert.deepEqual(a.message, original.message);
        }
        const shared = buildReport(i, table, asOf).share;
        const decoded = decodeShare(encodeShare(shared));
        assert.ok(decoded);
        assert.equal(decoded.deliveryReply, a.message ? (reply || 'unanswered') : undefined);
        const restored = inputFromShare(decoded);
        const sharedAnswer = answer(restored, table, asOf);
        if (sharedAnswer.message) assert.equal(claim.test(sharedAnswer.message.body), reply === 'yes');
        const local = answer({ ...restored, tracking: i.tracking }, table, asOf);
        assert.deepEqual(local.message, a.message);
        assert.ok(!Buffer.from(encodeShare(shared), 'base64url').toString().includes(numbers[id]));
      }
    });
  }

  test(id + ': delivery question is not asked when it does not apply', () => {
    const i = base(id);
    const cases = [
      { problem: 'damaged' },
      { trackingOnly: false },
      { carrierId: null },
      { carrierId: 'amazon' },
      { confirmedDeliveryScan: true },
      { deliveredDate: '2026-12-20', dateSource: 'page', confirmedDeliveryScan: true },
      { deliveredDate: '2026-12-20', dateSource: 'given', dateMeaning: 'delivered' },
      { scanStatus: 'in_transit' }, { scanStatus: 'out_for_delivery' }, { scanStatus: 'pickup_hold' },
      ...['etsy', 'ebay', 'amazon', 'walmart', 'store'].map(s => ({ entityId: s, sellerId: s })),
    ];
    for (const c of cases) {
      const x = { ...i, ...c };
      const e = [...table.entities, ...table.contact_rows].find(row => row.id === x.entityId) || { id: x.entityId };
      assert.equal(canAskDelivery(e, x), false, JSON.stringify(c));
      for (const deliveryReply of ['yes', 'no', 'unsure']) {
        assert.deepEqual(answer({ ...x, deliveryReply }, table, asOf), answer(x, table, asOf), JSON.stringify(c));
        assert.equal(buildReport({ ...x, deliveryReply }, table, asOf).share.deliveryReply, undefined);
      }
    }
    for (const value of ['YES', true, 1, '', null, 'delivered']) {
      assert.deepEqual(answer({ ...i, deliveryReply: value }, table, asOf), answer(i, table, asOf));
    }
  });

  test(id + ': changing the tracking number, carrier, store or problem discards the answer', () => {
    const raw = numbers[id];
    const context = { raw, det: detect(raw, { asOf }), carrierId: id, sellerId: null, problem: 'missing' };
    const key = deliveryContext(context);
    const otherNumber = { usps: '9400111899223344556688', ups: '1Z999AA10123456785', fedex: '123456789013' }[id];
    for (const reply of ['yes', 'no', 'unsure']) {
      const saved = saveDeliveryReply(key, reply);
      assert.equal(currentDeliveryReply(saved, key).reply, reply);
      const changes = [
        { raw: otherNumber, det: detect(otherNumber, { asOf }) },
        { raw: '', det: detect('', { asOf }) },
        ...['usps', 'ups', 'fedex', 'amazon', null].filter(c => c !== id).map(carrierId => ({ carrierId })),
        { sellerId: 'etsy' }, { problem: 'damaged' },
        ...['Delivered', 'In transit', 'Out for delivery', 'Available for pickup', 'Accepted at origin facility'].map(status => {
          const page = raw + '\n' + status;
          return { raw: page, det: detect(page, { asOf }) };
        }),
      ];
      for (const c of changes) {
        const cleared = currentDeliveryReply(saved, deliveryContext({ ...context, ...c }));
        assert.equal(cleared, null, JSON.stringify(c));
        assert.equal(currentDeliveryReply(cleared, key), null, 'changing back does not restore it');
      }
    }
    assert.equal(saveDeliveryReply(key, null), null);
    assert.equal(saveDeliveryReply(key, 'invalid'), null);
    assert.equal(currentDeliveryReply(null, key), null);
  });

  test(id + ': old and invalid shared links do not invent a delivery answer', () => {
    const i = base(id);
    const legacy = toSharePayload({ ...i, deliveryReply: undefined }, asOf);
    const arr = [1, legacy.entityId, legacy.carrierId, legacy.sellerId, legacy.problem, legacy.dateSource, legacy.expectedDateSource,
      legacy.deliveredDate, legacy.shippedDate, legacy.expectedDeliveryDate, asOf, legacy.scanStatus, 0];
    for (const old of [arr, [...arr, 0]]) {
      const p = decodeShare(codeOf(old));
      assert.ok(p);
      const restored = inputFromShare(p);
      assert.equal(restored.trackingOnly, undefined);
      assert.equal(restored.deliveryReply, undefined);
      assert.equal(claim.test(answer(restored, table, asOf).message.body), false);
      assert.equal(decodeShare(encodeShare(buildReport(restored, table, asOf).share)).deliveryReply, undefined);
    }
    // A previous link with a confirmed scan still says delivered and does not ask again.
    const confirmed = inputFromShare(decodeShare(codeOf([...arr, 1])));
    assert.equal(claim.test(answer(confirmed, table, asOf).message.body), true);
    assert.equal(canAskDelivery(entity(id), confirmed), false);

    const yes = rawCode(encodeShare(buildReport({ ...i, deliveryReply: 'yes' }, table, asOf).share));
    assert.equal(yes.length, 15);
    for (const bad of [true, 1, 'YES', 'delivered', '', null, {}, ['yes'], 'unanswered', 'no', 'unsure']) {
      const p = decodeShare(codeOf([...yes.slice(0, 14), bad]));
      assert.ok(p);
      assert.equal(claim.test(answer(inputFromShare(p), table, asOf).message.body), false, JSON.stringify(bad));
    }
    for (const [index, value] of [[1, 'etsy'], [2, null], [3, 'amazon'], [4, 'damaged'], [11, 'in_transit']]) {
      const changed = [...yes]; changed[index] = value;
      const p = decodeShare(codeOf(changed));
      assert.ok(p);
      assert.equal(p.deliveryReply, undefined);
      const m = answer(inputFromShare(p), table, asOf).message;
      if (m) assert.equal(claim.test(m.body), false);
    }
    assert.equal(decodeShare(codeOf([...yes, 'extra'])), null);
  });
}
