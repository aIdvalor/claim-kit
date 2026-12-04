import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../src/claim.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const { cases } = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url)));

for (const c of cases) {
  test(`${c.id}: ${c.why}`, () => {
    const out = evaluate(c.input, table, { asOf: c.asOf });
    for (const [k, v] of Object.entries(c.expect)) {
      assert.deepEqual(out[k], v, `${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(out[k])}`);
    }
    if (c.headlineIncludes) assert.match(out.headline, new RegExp(c.headlineIncludes));
    if (c.templateWhen) {
      assert.equal(!!out.template, true, 'expected a template');
      assert.equal(out.template.when, c.templateWhen);
    }
    if (c.noTemplate) assert.equal(out.template, null);
  });
}

test('needs_review rows still compute, and the warning quotes the open question', () => {
  const stub = { entities: [{
    id: 'demo', name: 'DemoCo', status: 'needs_review',
    open_questions: ['Deadline could not be confirmed on the official page.'],
    source_url: 'https://example.com/claims', last_verified: '2026-11-16',
    wait_hours: 0, wait_anchor: 'delivered', claim_window_days: 30, claim_window_anchor: 'delivered',
    steps: [{ title: 'Contact DemoCo', detail: 'Use the official page.' }],
    templates: [{ id: 'd', when: 'first_contact', subject: 's', body: 'b [tracking]' }],
  }] };
  const out = evaluate({ entityId: 'demo', deliveredDate: '2026-10-20', looked: true, scanStatus: 'delivered' }, stub, { asOf: '2026-11-16' });
  assert.equal(out.outcome, 'ready');
  assert.equal(out.offerTemplate, true);
  assert.ok(out.warnings.some(w => /needs review/.test(w) && /could not be confirmed/.test(w)));
});

test('bad scheduledDate: an unreadable scheduled delivery date is rejected', () => {
  const out = evaluate({ entityId: 'ups', scheduledDate: '11/01/2026', looked: true, scanStatus: 'delivered' }, table, { asOf: '2026-11-16' });
  assert.equal(out.outcome, 'invalid_input');
  assert.match(out.headline, /scheduled delivery date is not a valid date/);
});
