import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addBusinessDays, addDays, addMonths, isIsoDate } from '../src/dates.js';

const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));

test('six entities: three carriers and three marketplaces, each sourced and dated', () => {
  assert.equal(table.entities.length, 6);
  assert.deepEqual(table.entities.map(e => e.id), ['usps', 'ups', 'fedex', 'amazon', 'ebay', 'etsy']);
  assert.deepEqual(table.entities.filter(e => e.kind === 'carrier').map(e => e.id), ['usps', 'ups', 'fedex']);
  assert.deepEqual(table.entities.filter(e => e.kind === 'marketplace').map(e => e.id), ['amazon', 'ebay', 'etsy']);
});

test('every row has an official source, a last-verified date, and a status', () => {
  for (const e of table.entities) {
    assert.match(e.source_url, /^https:\/\//, e.id);
    assert.match(e.last_verified, /^\d{4}-\d{2}-\d{2}$/, e.id);
    assert.ok(['verified', 'needs_review'].includes(e.status), e.id);
    if (e.status === 'needs_review') assert.ok(e.open_questions.length > 0, e.id);
    assert.equal(typeof e.has_published_claim_path, 'boolean', e.id);
    assert.ok(Array.isArray(e.steps) && e.steps.length > 0, e.id);
    assert.ok(Array.isArray(e.templates) && e.templates.length > 0, e.id);
    assert.ok(e.claim_window_days != null || e.claim_window_months != null, e.id);
  }
});

test('date helpers: 60 days, 9 months, and 3 business days over a weekend', () => {
  assert.equal(isIsoDate('2026-11-16'), true);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(addDays('2026-09-16', 60), '2026-11-15');
  assert.equal(addDays('2026-10-01', 60), '2026-11-30');
  assert.equal(addMonths('2026-03-16', 9), '2026-12-16');
  assert.equal(addBusinessDays('2026-11-13', 3), '2026-11-18'); // Fri + 3 weekdays = Wed
  assert.equal(addBusinessDays('2026-11-11', 3), '2026-11-16'); // Wed + 3 weekdays = Mon
});
