import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detect, detectNumber, firstDate } from '../src/detect.js';
const one = s => { const r = detectNumber(s); return r.sure ? r.candidates[0].id : r.candidates.map(c => c.id).join('|') || r.kind; };

test('detect: distinctive formats are sure', () => {
  assert.equal(one('1Z999AA10123456784'), 'ups');
  assert.equal(one('1z 999 aa1 0123 4567 84'), 'ups');
  assert.equal(one('EA123456789US'), 'usps');
  assert.equal(one('9400111899223344556677'), 'usps');
  assert.equal(one('TBA123456789012'), 'amazon');
  assert.equal(one('112-1234567-1234567'), 'amazon');
  assert.equal(one('12-34567-89012'), 'ebay');
});
test('detect: collisions ask instead of guessing', () => {
  // v3.1 (red-team item 9): 92/20-digit asks what the label says; 2000… and 10 digits are "store unknown".
  assert.equal(one('9205590164917312751089'), 'usps|fedex|ups|store'); // 22 digits from 92
  assert.equal(one('92055901649173127510'), 'usps|fedex|ups|store');   // 20 digits
  assert.equal(one('200012345678901'), 'walmart|etsy|store');          // 15 digits from 2000
  assert.equal(one('1234567890'), 'etsy|walmart|store');               // 10 digits
  assert.equal(detectNumber('9205590164917312751089').sure, false);
});
test('detect: unknown and empty', () => {
  assert.equal(detectNumber('').kind, 'none');
  assert.equal(detectNumber('hello').kind, 'unknown');
  assert.equal(detectNumber('12345').candidates.length, 0);
});
test('page text: USPS page → carrier, spaced number, delivered and mailing dates', () => {
  const r = detect('USPS Tracking\n9400 1118 9922 3344 5566 77\nDelivered, In/At Mailbox\nNovember 21, 2026, 2:14 pm\nAccepted at USPS Origin Facility\nNovember 14, 2026', { asOf: '2026-11-23' });
  assert.equal(r.page, true); assert.equal(r.candidates[0].id, 'usps'); assert.equal(r.sure, true);
  assert.equal(r.value, '9400111899223344556677'); assert.equal(r.deliveredDate, '2026-11-21'); assert.equal(r.shippedDate, '2026-11-14');
  assert.equal(r.scanStatus, 'delivered');
});
test('page text: Amazon order page with no year, and numeric UPS/FedEx dates', () => {
  const a = detect('Delivered Friday, Nov 20\nYour package was left near the front door.\nOrder # 112-1234567-1234567', { asOf: '2026-11-23' });
  assert.equal(a.candidates[0].id, 'amazon'); assert.equal(a.value, '112-1234567-1234567'); assert.equal(a.deliveredDate, '2026-11-20');
  const u = detect('UPS tracking 1Z999AA10123456784 Delivered On: Friday, 11/20/2026 at 2:14 P.M. Left At: Front Door', { asOf: '2026-11-23' });
  assert.equal(u.candidates[0].id, 'ups'); assert.equal(u.deliveredDate, '2026-11-20');
});
test('page text: carrier name settles a collision; signature; not delivered yet', () => {
  const f = detect('FedEx Ground Economy 9205590164917312751089 Delivered Nov 19 Signed for by: A. DOE', { asOf: '2026-11-23' });
  assert.equal(f.sure, true); assert.equal(f.candidates[0].id, 'fedex'); assert.equal(f.signature, true);
  assert.equal(detect('USPS 9400111899223344556677 Out for Delivery, Expected Delivery by 9pm', { asOf: '2026-11-23' }).scanStatus, 'out_for_delivery');
  assert.equal(detect('Your package is on the way with UPS 1Z999AA10123456784 arriving soon', {}).scanStatus, 'in_transit');
  assert.equal(detect('Scheduled delivery Nov 25, 2026 UPS 1Z999AA10123456784 in transit now').deliveredDate, null);
});
test('dates: year rollover and invalid dates', () => {
  assert.equal(firstDate('Dec 30', '2027-01-02'), '2026-12-30');
  assert.equal(firstDate('Feb 30, 2026', '2026-03-01'), null);
  assert.equal(firstDate('no date here', '2026-03-01'), null);
});
