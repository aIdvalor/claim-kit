import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DISCLAIMER, SHARE_VERSION, PUBLIC_PAGE, ISSUE_NEW,
  sanitizeShare, toSharePayload, encodeShare, decodeShare, inputFromShare,
  buildReport, categoryLabel, shareUrl, issueUrl, looksIdentifying,
} from '../src/report.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const issueTpl = readFileSync(new URL('../.github/ISSUE_TEMPLATE/looks-off.yml', import.meta.url), 'utf8');
const asOf = '2026-11-23';
const R = (i, day = asOf) => buildReport(i, table, day);

test('disclaimer is the verbatim legal line', () => {
  assert.equal(DISCLAIMER, 'Not legal advice.');
  assert.equal(R({ entityId: 'ups', deliveredDate: '2026-11-22', dateSource: 'given' }).disclaimer, 'Not legal advice.');
  assert.match(html, /Not legal advice\./);
  assert.match(issueTpl, /Not legal advice\./);
});

test('report: UPS with a given date has one headline, next step, and a deadline', () => {
  const r = R({ entityId: 'ups', deliveredDate: '2026-11-22', dateSource: 'given', tracking: '1Z999AA10123456784' });
  assert.equal(r.headline, 'File a UPS claim by Thu, Jan 21, 2027');
  assert.match(r.next, /Start a claim on the UPS claims page/);
  assert.doesNotMatch(r.next, /Jan 21/); // deadline lives in the headline and the list, not restated here
  assert.equal(r.nextDistinct, true);
  assert.ok(r.deadlines.length >= 1 && r.deadlines.length <= 3);
  assert.ok(r.deadlines.some(d => d.date === '2027-01-21' || /Jan 21/.test(d.label)));
  assert.equal(r.kind, 'ready');
  assert.equal(r.category, 'UPS, never arrived');
  assert.equal(r.dateKnown, true);
  assert.equal(r.dateApprox, false);
});

test('report: a guessed date never yields an exact deadline', () => {
  const r = R({ entityId: 'ups', deliveredDate: '2026-11-22', dateSource: 'guess', tracking: '1Z999AA10123456784' });
  assert.equal(r.headline, 'File a UPS claim');
  assert.doesNotMatch(r.headline + r.next, /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun),/);
  assert.ok(r.deadlines.every(d => d.date === null && d.state === 'rule'));
  assert.match(r.deadlines[0].text, /60 days of the scheduled delivery date/);
});

test('report: Amazon wait names the wait day only when the date is given', () => {
  const r = R({ entityId: 'amazon', deliveredDate: '2026-11-22', dateSource: 'given' });
  assert.equal(r.kind, 'wait');
  assert.match(r.headline, /Wait until Tue, Nov 24, 2026, then contact Amazon/);
  assert.equal(r.nextDistinct, false); // same instruction as the headline, so the page hides the repeat
  assert.ok(r.deadlines.some(d => d.date === '2026-11-24' || /Nov 24/.test(d.label)));
  const guessed = R({ entityId: 'amazon', dateSource: 'guess' });
  assert.doesNotMatch(guessed.headline, /Nov 24/);
  assert.ok(guessed.deadlines.every(d => d.date === null));
});

test('report: closed Amazon window from an expected delivery date', () => {
  const r = R({ entityId: 'amazon', expectedDeliveryDate: '2026-09-01', expectedDateSource: 'given', dateSource: 'guess' });
  assert.equal(r.kind, 'closed');
  assert.match(r.headline, /deadline passed/);
  assert.match(r.next, /will not draft a message that implies you are on time/);
});

test('report: damaged case keeps the damage path and category', () => {
  const r = R({ entityId: 'ups', problem: 'damaged', deliveredDate: '2026-11-21', dateSource: 'given' });
  assert.equal(r.category, 'UPS, arrived damaged');
  assert.match(r.headline.toLowerCase() + r.next.toLowerCase() + (r.answer.tip || '').toLowerCase(), /damage|photo|claim/);
});

test('report: USPS without a mailing date asks for it, no invented date', () => {
  const r = R({ entityId: 'usps', deliveredDate: '2026-11-21', dateSource: 'given' });
  assert.equal(r.kind, 'needs_shipped');
  assert.match(r.next, /mailing date/);
  assert.ok(r.deadlines.every(d => d.date === null));
});

test('categoryLabel includes marketplace and carrier when both are set', () => {
  assert.equal(categoryLabel({ entityId: 'amazon', carrierId: 'usps', problem: 'missing' }), 'Amazon, carried by USPS, never arrived');
});

test('sanitizeShare strips names, emails, addresses, tracking and order numbers', () => {
  const dirty = {
    entityId: 'ups',
    problem: 'missing',
    dateSource: 'given',
    deliveredDate: '2026-11-22',
    asOf: '2026-11-23',
    name: 'Jane Doe',
    email: 'jane@example.com',
    address: '123 Main St, Anytown WA 98000',
    tracking: '1Z999AA10123456784',
    order: '112-1234567-1234567',
    message: 'Call me at jane@example.com',
    pasted: 'Delivered to Jane Doe, jane@example.com',
  };
  const p = sanitizeShare(dirty);
  assert.deepEqual(Object.keys(p).sort(), [
    'asOf', 'carrierId', 'dateSource', 'deliveredDate', 'entityId',
    'expectedDateSource', 'expectedDeliveryDate', 'problem', 'scanStatus',
    'sellerId', 'shippedDate', 'signature', 'v',
  ]);
  const blob = JSON.stringify(p);
  assert.equal(looksIdentifying(blob), false);
  assert.doesNotMatch(blob, /Jane|Doe|jane@|Main St|1Z999|112-1234567|98000|message|pasted|name|email|address|tracking|order/i);
  assert.equal(p.entityId, 'ups');
  assert.equal(p.deliveredDate, '2026-11-22');
  assert.equal(p.asOf, asOf);
  // A non-date in a date field is dropped, not passed through.
  assert.equal(sanitizeShare({ entityId: 'ups', deliveredDate: 'jane@example.com', asOf: asOf }).deliveredDate, null);
  assert.equal(sanitizeShare({ entityId: 'not-a-carrier', problem: 'explode' }).entityId, null);
  assert.equal(sanitizeShare({ entityId: 'ups', problem: 'explode' }).problem, 'missing');
});

test('encode/decode round-trips dates and category only; junk and other versions fail', () => {
  const input = {
    entityId: 'amazon', carrierId: 'usps', sellerId: 'amazon', problem: 'missing',
    dateSource: 'given', expectedDateSource: 'given',
    deliveredDate: '2026-11-22', expectedDeliveryDate: '2026-11-20',
    asOf, scanStatus: 'delivered', signature: false,
    tracking: 'TBA123456789012', name: 'Alex Roe', email: 'alex@example.com',
  };
  const code = encodeShare(toSharePayload(input, asOf));
  assert.equal(looksIdentifying(code), false);
  assert.doesNotMatch(code, /Alex|Roe|alex@|TBA123|@/);
  const back = decodeShare(code);
  assert.equal(back.v, SHARE_VERSION);
  assert.equal(back.entityId, 'amazon');
  assert.equal(back.carrierId, 'usps');
  assert.equal(back.sellerId, 'amazon');
  assert.equal(back.deliveredDate, '2026-11-22');
  assert.equal(back.expectedDeliveryDate, '2026-11-20');
  assert.equal(back.asOf, asOf);
  assert.equal(back.tracking, undefined);
  assert.equal(back.name, undefined);
  const rebuilt = R(inputFromShare(back), back.asOf);
  const original = R(input);
  assert.equal(rebuilt.headline, original.headline);
  assert.equal(decodeShare('not-valid'), null);
  assert.equal(decodeShare(''), null);
  // Tamper the version slot.
  const raw = JSON.parse(Buffer.from(code.replace(/-/g, '+').replace(/_/g, '/') + '==', 'base64').toString('utf8'));
  raw[0] = 99;
  const bad = Buffer.from(JSON.stringify(raw)).toString('base64').replace(/=+$/, '');
  assert.equal(decodeShare(bad), null);
});

test('shared report from a payload matches the dated report, without identifiers', () => {
  const input = { entityId: 'ups', deliveredDate: '2026-11-22', dateSource: 'given', tracking: '1Z999AA10123456784', name: 'Jane Doe' };
  const r = R(input);
  const p = decodeShare(encodeShare(r.share));
  const shared = R(inputFromShare(p), p.asOf);
  assert.equal(shared.headline, r.headline);
  assert.deepEqual(shared.deadlines, r.deadlines);
  assert.equal(looksIdentifying(JSON.stringify(shared.share)), false);
});

test('shareUrl and issueUrl stay free of identifiers and point at the public form', () => {
  const r = R({ entityId: 'ups', deliveredDate: '2026-11-22', dateSource: 'given', tracking: '1Z999AA10123456784', email: 'jane@example.com' });
  const link = shareUrl(encodeShare(r.share), PUBLIC_PAGE);
  assert.match(link, /^https:\/\/aidvalor\.github\.io\/claim-kit\/#r=/);
  assert.equal(looksIdentifying(link), false);
  const issue = issueUrl(r, link);
  assert.ok(issue.startsWith(ISSUE_NEW + '?'));
  assert.match(issue, /template=looks-off\.yml/);
  assert.equal(looksIdentifying(issue), false);
  assert.match(decodeURIComponent(issue.replace(/\+/g, ' ')), /File a UPS claim/);
});
