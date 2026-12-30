import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/answer.js';
import { evaluate } from '../src/claim.js';
import { buildPlan } from '../src/plan.js';
import { buildReport, decodeShare, encodeShare, inputFromShare } from '../src/report.js';
import { buildIcs } from '../src/ics.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const checked = '2026-12-30';
const input = (deliveredDate, extra = {}) => ({ entityId: 'etsy', sellerId: 'etsy', carrierId: 'usps', problem: 'missing', deliveredDate, dateSource: 'given', ...extra });
const ics = r => buildIcs(r).replace(/\r\n /g, '');

for (const c of [
  {
    name: 'Dec 2, 2026: one-day Etsy window is urgent',
    date: '2026-12-02', opens: '2027-01-01', deadline: '2027-01-01', state: 'urgent',
    line: 'If you message the seller today, you have one day to open a case yourself: Fri, Jan 1, 2027. Check your Etsy order that day.',
    contacted: 'You have one day to open a case yourself: Fri, Jan 1, 2027. Check your Etsy order that day.',
    ready: 'You have one day to open a case yourself: Fri, Jan 1, 2027. Check your Etsy order today.',
    readyState: 'urgent',
  },
  {
    name: 'Dec 27, 2026: normal Etsy window runs Jan 3 to Jan 26',
    date: '2026-12-27', opens: '2027-01-03', deadline: '2027-01-26', state: 'wait',
    line: 'If you message the seller today, you can open a case yourself from Sun, Jan 3, 2027 · Last day Tue, Jan 26, 2027',
    contacted: 'You can open a case yourself from Sun, Jan 3, 2027 · Last day Tue, Jan 26, 2027',
    ready: 'You can open a case yourself now · Last day Tue, Jan 26, 2027',
    readyState: 'ready',
  },
]) {
  test(c.name, () => {
    const i = input(c.date);
    const a = answer(i, table, checked);
    assert.equal(a.h1, 'Message the seller on Etsy now');
    assert.deepEqual([a.caseOpens, a.deadline], [c.opens, c.deadline]);
    assert.equal(a.dateLine.text, c.line);
    assert.equal(a.dateLine.state, c.state);
    assert.equal(a.message.channel, 'Etsy’s “Help with order” message');
    assert.deepEqual(a.reminders.map(r => [r.kind, r.date]), [['contact', c.opens], ['deadline', c.deadline]]);
    assert.equal(a.reminders[0].title, c.contacted);
    assert.equal(a.reminders[0].label, 'Remind me when I can open an Etsy case myself');
    for (const r of a.reminders) assert.match(ics(r), /open the case yourself/);

    const report = buildReport(i, table, checked);
    assert.equal(report.next, a.h1);
    assert.deepEqual(report.deadlines.map(d => d.date), [checked, c.opens, c.deadline]);
    assert.equal(report.deadlines[1].text, c.line);
    assert.equal(report.deadlines[1].state, c.state);
    assert.doesNotMatch(JSON.stringify({ line: a.dateLine, reminders: a.reminders, deadlines: report.deadlines }), /a case opens|case may open|"Opens /i);

    const shared = decodeShare(encodeShare(report.share));
    const restored = answer(inputFromShare(shared), table, shared.asOf);
    assert.deepEqual(restored.dateLine, a.dateLine);
    assert.deepEqual(restored.reminders, a.reminders);

    const contactedInput = input(c.date, { contactedSellerOn: checked });
    const contacted = answer(contactedInput, table, checked);
    assert.equal(contacted.dateLine.text, c.contacted);
    assert.equal(contacted.dateLine.state, c.state);
    const core = { ...contactedInput, estimatedDeliveryDate: c.date, looked: true };
    assert.match(evaluate(core, table, { asOf: checked }).headline, c.opens === c.deadline ? /have one day to open a case yourself/ : /can open a case yourself from/);
    assert.match(buildPlan(core, table, checked).h1, c.opens === c.deadline ? /have one day to open a case yourself/ : /can open a case yourself from/);

    const ready = answer(contactedInput, table, c.opens);
    assert.equal(ready.dateLine.text, c.ready);
    assert.equal(ready.dateLine.state, c.readyState);
    assert.match(ready.h1, /Open an Etsy case yourself by/);
    assert.equal(ready.message.channel, 'Etsy’s case form');
  });
}

test('Etsy: reversed dates keep the existing warning instead of offering a one-day window', () => {
  for (const extra of [{}, { contactedSellerOn: checked }]) {
    const i = input('2026-12-01', extra);
    const a = answer(i, table, checked);
    assert.deepEqual([a.caseOpens, a.deadline], ['2027-01-01', '2026-12-31']);
    assert.equal(a.dateLine.state, 'urgent');
    assert.equal(a.dateLine.text, 'The 48-hour wait ' + (extra.contactedSellerOn ? 'after your message' : 'if you message today')
      + ' ends after the deadline on Thu, Dec 31, 2026. Check with Etsy before opening a case.');
    assert.deepEqual(a.reminders.map(r => r.kind), ['deadline']);
    assert.equal(a.reminders[0].title, 'Etsy: last day to open a non-delivery case');
    assert.equal(buildReport(i, table, checked).deadlines[1].state, 'closed');
  }
});
