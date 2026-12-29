// Pure: personal deadline report for a claim-kit case. Composes answer() (and
// buildPlan() only when dates are exact). No I/O, no network, no model.
// Share links hold dates and category only — never names, emails, addresses,
// tracking or order numbers.
import { answer } from './answer.js';
import { scanWasConfirmed, canAskDelivery, DELIVERY_REPLIES } from './delivery-draft.js';
import { buildPlan, shortDate, daysBetween } from './plan.js';
import { isIsoDate } from './dates.js';
import { NAMES, CARRIERS } from './detect.js';

export const SHARE_VERSION = 1;
export const DISCLAIMER = 'Not legal advice.';
export const ISSUE_NEW = 'https://github.com/aIdvalor/claim-kit/issues/new';
// Intended public page after Vlad says yes. Copied links use the current origin when the page is local.
export const PUBLIC_PAGE = 'https://aidvalor.github.io/claim-kit/';

const ENTITIES = ['usps', 'ups', 'fedex', 'amazon', 'ebay', 'etsy', 'walmart', 'store'];
const PROBLEMS = ['missing', 'damaged'];
const DATE_SOURCES = ['guess', 'given', 'page', 'approx'];
const SCANS = ['delivered', 'in_transit', 'out_for_delivery', 'pickup_hold'];
const ID = k => ENTITIES.includes(k) ? k : null;
const SRC = k => DATE_SOURCES.includes(k) ? k : 'guess';

/** Drop anything that is not a category id, a date source, an ISO date, as-of, or a signature flag. */
export function sanitizeShare(raw = {}) {
  const entityId = ID(raw.entityId) || ID(raw.sellerId) || ID(raw.carrierId);
  const carrierId = ID(raw.carrierId);
  const sellerId = ID(raw.sellerId);
  const date = v => (isIsoDate(v) ? v : null);
  const payload = {
    v: SHARE_VERSION,
    entityId: entityId || null,
    carrierId: carrierId && CARRIERS.includes(carrierId) ? carrierId : (carrierId === 'amazon' ? 'amazon' : null),
    sellerId: sellerId || null,
    problem: PROBLEMS.includes(raw.problem) ? raw.problem : 'missing',
    dateSource: SRC(raw.dateSource),
    expectedDateSource: SRC(raw.expectedDateSource),
    deliveredDate: date(raw.deliveredDate),
    shippedDate: date(raw.shippedDate),
    expectedDeliveryDate: date(raw.expectedDeliveryDate),
    asOf: date(raw.asOf),
    scanStatus: SCANS.includes(raw.scanStatus) ? raw.scanStatus : 'delivered',
    signature: raw.signature === true || raw.signature === 1,
  };
  const ev = raw.deliveryEvidence;
  if (Number.isInteger(ev) && ev > 0 && ev <= 7) {
    let clean = payload.scanStatus === 'delivered' ? ev : ev & 4;
    if (payload.dateSource !== 'given' || !payload.deliveredDate) clean &= 1;
    if (clean) payload.deliveryEvidence = clean;
  }
  // Optional: the main page asked about a bare tracking number. Only an explicit Yes claims delivery.
  const reply = raw.deliveryReply;
  if (reply === 'unanswered' || DELIVERY_REPLIES.includes(reply)) {
    const entity = { id: payload.entityId };
    if (canAskDelivery(entity, { ...payload, trackingOnly: true, confirmedDeliveryScan: !!((payload.deliveryEvidence || 0) & 1),
      dateMeaning: (payload.deliveryEvidence || 0) & 2 ? 'delivered' : (payload.deliveryEvidence || 0) & 4 ? 'scheduled' : 'unknown' })) {
      payload.deliveryReply = reply;
    }
  }
  return payload;
}

export function toSharePayload(input = {}, asOf) {
  const entityId = input.entityId;
  const sellerish = ['amazon', 'ebay', 'etsy', 'walmart', 'store'];
  const carrierId = input.carrierId || (CARRIERS.includes(entityId) ? entityId : null);
  const sellerId = input.sellerId || (sellerish.includes(entityId) ? entityId : null);
  return sanitizeShare({ ...input, entityId, carrierId, sellerId, asOf: asOf || input.asOf });
}

/** Compact, versioned, URL-safe. Unknown keys and identifying fields never enter the string. */
export function encodeShare(payload) {
  const p = sanitizeShare(payload);
  const arr = [SHARE_VERSION, p.entityId, p.carrierId, p.sellerId, p.problem, p.dateSource, p.expectedDateSource,
    p.deliveredDate, p.shippedDate, p.expectedDeliveryDate, p.asOf, p.scanStatus, p.signature ? 1 : 0];
  // Optional: older links have 13 fields and still open, with unknown delivery evidence omitted.
  if (p.deliveryEvidence || p.deliveryReply) arr.push(p.deliveryEvidence || 0);
  if (p.deliveryReply) arr.push(p.deliveryReply);
  const s = JSON.stringify(arr);
  const b = (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'utf8').toString('base64'))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return b;
}

export function decodeShare(code) {
  try {
    const b = String(code || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = b.length % 4 === 0 ? '' : '='.repeat(4 - (b.length % 4));
    const s = typeof atob === 'function' ? atob(b + pad) : Buffer.from(b + pad, 'base64').toString('utf8');
    const a = JSON.parse(s);
    if (!Array.isArray(a) || a[0] !== SHARE_VERSION || ![13, 14, 15].includes(a.length)) return null;
    const p = sanitizeShare({
      entityId: a[1], carrierId: a[2], sellerId: a[3], problem: a[4],
      dateSource: a[5], expectedDateSource: a[6], deliveredDate: a[7], shippedDate: a[8],
      expectedDeliveryDate: a[9], asOf: a[10], scanStatus: a[11], signature: a[12], deliveryEvidence: a[13], deliveryReply: a[14],
    });
    if (!p.entityId || !p.asOf) return null;
    return p;
  } catch {
    return null;
  }
}

export function inputFromShare(p) {
  const ev = p.deliveryEvidence || 0;
  return {
    confirmedDeliveryScan: !!(ev & 1),
    dateMeaning: ev & 2 ? 'delivered' : ev & 4 ? 'scheduled' : 'unknown',
    entityId: p.entityId, carrierId: p.carrierId, sellerId: p.sellerId, problem: p.problem,
    dateSource: p.dateSource, expectedDateSource: p.expectedDateSource,
    deliveredDate: p.deliveredDate, shippedDate: p.shippedDate, expectedDeliveryDate: p.expectedDeliveryDate,
    scanStatus: p.scanStatus, signature: p.signature,
    ...(p.deliveryReply ? { trackingOnly: true, deliveryReply: p.deliveryReply === 'unanswered' ? null : p.deliveryReply } : {}),
  };
}

export function categoryLabel(input = {}) {
  const entity = NAMES[input.entityId] || 'the store';
  const problem = input.problem === 'damaged' ? 'arrived damaged' : 'never arrived';
  const carrier = input.carrierId && input.carrierId !== input.entityId && NAMES[input.carrierId]
    ? `, carried by ${NAMES[input.carrierId]}` : '';
  return `${entity}${carrier}, ${problem}`;
}

// The main page stores Etsy's estimated delivery date in deliveredDate.
function etsyPlanInput(a, input) {
  return a.entityId === 'etsy' ? { ...input, estimatedDeliveryDate: input.deliveredDate || input.estimatedDeliveryDate } : input;
}

function firstStep(a, input, table, asOf) {
  if (a.kind === 'not_yet') return a.why;
  if (a.kind === 'invalid') return a.why || 'Check the date, then try again.';
  if (a.kind === 'needs_shipped') return 'Add the mailing date to see the exact window. The published rule is below.';
  if (a.kind === 'closed') return `The published window has closed. You can still contact ${a.name} directly. This tool will not draft a message that implies you are on time.`;
  if (a.kind === 'wait' && a.held) return `Wait until ${shortDate(a.held)}, then contact ${a.name}.`;
  if (a.kind === 'rule' || !a.dateKnown || a.dateApprox) return a.h1 + (a.dateLine && a.dateLine.state === 'rule' ? ' The published rule is below.' : '');
  if (a.kind === 'ready' || a.kind === 'damaged') {
    if (a.entityId === 'etsy' && a.caseOpens) return a.h1;
    const plan = buildPlan({ ...input, looked: true, entityId: a.entityId }, table, asOf);
    const first = plan && plan.rows && plan.rows[0] ? plan.rows[0].text : null;
    if (first) return first;
  }
  return a.h1;
}

/** True when "what to do next" adds something the headline does not already say. */
export function nextIsDistinct(headline, next) {
  if (!next) return false;
  const n = String(next).replace(/\.$/, '').trim();
  const h = String(headline).replace(/\.$/, '').trim();
  if (!n || n === h) return false;
  if (n.startsWith(h) || h.startsWith(n)) return false;
  return true;
}

function deadlineItems(a, input, table, asOf) {
  const exact = a.dateKnown && !a.dateApprox && a.dateSource !== 'guess' && a.kind !== 'rule';
  const items = [];
  if (!exact) {
    const text = (a.dateLine && a.dateLine.text) || a.ruleText;
    if (text) items.push({ key: 'rule', label: 'Published rule', date: null, text, state: 'rule' });
    return items;
  }
  if (a.entityId === 'etsy' && (a.caseOpens || a.kind === 'closed') && input.problem !== 'damaged') {
    const plan = buildPlan({ ...etsyPlanInput(a, input), looked: true, entityId: a.entityId }, table, asOf);
    return plan.rows.slice(0, 3).map(r => ({ key: r.date || r.key, label: r.key, date: r.date || null, text: r.text, state: r.state }));
  }
  if (a.held && asOf < a.held) {
    items.push({ key: 'wait', label: `Wait until ${shortDate(a.held, false)}`, date: a.held, text: `Then contact ${a.name}`, state: 'wait' });
  }
  const plan = buildPlan({ ...input, looked: true, entityId: a.entityId }, table, asOf);
  if (plan && plan.rows) {
    for (const r of plan.rows) {
      if (r.state === 'wait' && a.held && r.date === a.held) continue;
      items.push({ key: r.date || r.key, label: r.key, date: r.date || null, text: r.text, state: r.state });
    }
  } else if (a.deadline) {
    const left = daysBetween(asOf, a.deadline);
    const state = asOf > a.deadline ? 'closed' : (left <= 7 ? 'urgent' : 'ready');
    items.push({ key: 'deadline', label: `${asOf > a.deadline ? 'Closed' : 'File by'} ${shortDate(a.deadline, false)}`, date: a.deadline, text: a.h1, state });
  }
  // De-dupe identical dates+text, cap at 3.
  const seen = new Set();
  return items.filter(it => {
    const k = `${it.date || ''}|${it.label}|${it.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 3);
}

function shareEvidence(input) {
  let ev = 0;
  // Page dates are already recorded by dateSource; save other positive evidence explicitly.
  if (scanWasConfirmed(input) && input.dateSource !== 'page') ev |= 1;
  if (input.dateSource === 'given' && isIsoDate(input.deliveredDate)) {
    if (input.dateMeaning === 'delivered') ev |= 2;
    if (input.dateMeaning === 'scheduled') ev |= 4;
  }
  return ev;
}

/**
 * Personal deadline report: one editorial headline, what to do next, and the key dates.
 * Exact calendar deadlines appear only when answer() allows them (never on a guessed date).
 */
export function buildReport(input, table, asOf) {
  const a = answer(input, table, asOf);
  // Save only positive evidence, so a reload keeps drafts the person established.
  const deliveryEvidence = a.entityId === 'ebay' ? 0 : shareEvidence(input);
  const entity = [...(table.entities || []), ...(table.contact_rows || [])].find(x => x.id === input.entityId);
  const deliveryReply = a.message && canAskDelivery(entity, input)
    ? (DELIVERY_REPLIES.includes(input.deliveryReply) ? input.deliveryReply : 'unanswered') : undefined;
  const share = toSharePayload({ ...input, deliveryEvidence, deliveryReply, entityId: a.entityId || input.entityId }, asOf);
  const next = firstStep(a, input, table, asOf);
  return {
    headline: a.h1,
    next,
    nextDistinct: nextIsDistinct(a.h1, next),
    deadlines: deadlineItems(a, input, table, asOf),
    why: a.why || '',
    kind: a.kind,
    name: a.name,
    category: categoryLabel({ ...input, entityId: a.entityId || input.entityId }),
    dateApprox: !!a.dateApprox,
    dateKnown: !!a.dateKnown,
    source: a.source,
    disclaimer: DISCLAIMER,
    share,
    answer: a,
  };
}

export function shareUrl(code, base) {
  const root = base || PUBLIC_PAGE;
  const slash = root.endsWith('/') ? root : root + '/';
  return `${slash}#r=${code}`;
}

/** Public GitHub issue form. Nothing is submitted from the page; the visitor opens the form themselves. */
export function issueUrl(report, link) {
  const title = `[looks off] ${report.kind || 'report'} · ${report.category || 'case'}`;
  const seen = `${report.headline}${report.deadlines.length ? ' · ' + report.deadlines.map(d => d.label).join('; ') : ''}`;
  const q = new URLSearchParams({
    template: 'looks-off.yml',
    title,
    report_link: link,
    what_you_saw: seen.slice(0, 200),
  });
  return `${ISSUE_NEW}?${q.toString()}`;
}

/** True if a string looks like it carries a name, email, address, or tracking/order number. Used in tests. */
export function looksIdentifying(s) {
  const t = String(s || '');
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(t)) return true;
  if (/\b1Z[0-9A-Z]{16}\b/i.test(t)) return true;
  if (/\b\d{3}-\d{7}-\d{7}\b/.test(t)) return true;
  if (/\b(tracking|order number|@|mailto:)\b/i.test(t) && /[0-9]{6,}/.test(t)) return true;
  return false;
}
