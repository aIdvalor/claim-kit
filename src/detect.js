// Pure, offline: guess the carrier or marketplace from a pasted number, or pull the
// carrier, number and dates out of pasted tracking-page text. No I/O, no network, no model.
// Format patterns only; nothing here is checked against a carrier. A format match is a hint,
// never proof (red-team 2026-11-23, item 9): only distinctive shapes are "sure", and the
// chip always says "not verified".
import { isIsoDate, ymd } from './dates.js';

export const NAMES = { usps: 'USPS', ups: 'UPS', fedex: 'FedEx', amazon: 'Amazon', ebay: 'eBay', etsy: 'Etsy', walmart: 'Walmart', store: 'the store' };
export const CARRIERS = ['usps', 'ups', 'fedex', 'amazon'];
const c = (id, type, label) => ({ id, type, label: label || (id === 'store' ? 'An online store' : NAMES[id]) });
const other = () => c('store', 'other', 'Something else');
const r = (kind, candidates, sure, value, extra = {}) => ({ kind, candidates, sure, value, ...extra });
// "Order number · store unknown": a store picker, most likely first.
const storePick = (value, first) => r('order', [...new Set([first, 'walmart', 'etsy', 'store'])].map(id => c(id, 'order', id === 'store' ? 'Another store' : undefined)), false, value, { storeUnknown: true });

/** One token → candidates. sure=true means one candidate and a distinctive format. */
export function detectNumber(raw) {
  const s = String(raw || '').trim();
  if (!s) return r('none', [], false, '');
  const order = s.replace(/^(?:order\s*)?(?:no\.?|number)?\s*/i, '').trim();
  // Amazon 3-7-7 and eBay 2-5-5 order shapes: provisional hints. No seller or fulfillment is inferred.
  if (/^\d{3}-\d{7}-\d{7}$/.test(order)) return r('order', [c('amazon', 'order')], true, order);
  if (/^\d{2}-\d{5}-\d{5}$/.test(order)) return r('order', [c('ebay', 'order')], true, order);
  // Walmart-like 7-8, and #1234: order number, store unknown.
  if (/^\d{7}-\d{8}$/.test(order)) return storePick(order, 'walmart');
  if (/^#\s?\d{3,6}$/.test(order) || /^order\s*#\s?\d{3,6}$/i.test(s)) return storePick('#' + order.replace(/\D/g, ''), 'store');
  const t = s.replace(/[\s-]/g, '').toUpperCase();
  // UPS is strong only for 1Z + 16 alphanumerics.
  if (/^1Z[0-9A-Z]{16}$/.test(t)) return r('tracking', [c('ups', 'tracking')], true, t);
  if (/^TBA\d{12}$/.test(t)) return r('tracking', [c('amazon', 'tracking')], true, t);
  // UPS T + 10 digits: a hint.
  if (/^T\d{10}$/.test(t)) return r('tracking', [c('ups', 'tracking'), other()], false, t);
  // Two letters, nine digits, two letters: postal format. US suffix = issued by USPS.
  // Claim eligibility is never inferred from the shape.
  if (/^[A-Z]{2}\d{9}US$/.test(t)) return r('tracking', [c('usps', 'tracking')], true, t, { postal: true });
  if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(t)) return r('tracking', [c('usps', 'tracking', 'USPS (delivered it)'), other()], false, t, { postal: true, intl: true, question: 'What does the label or order say?' });
  if (/^\d+$/.test(t)) {
    // USPS IMpb with a 420 + ZIP routing prefix: keep the 22-digit tracking part.
    const impb = /^420\d{5}(?:\d{4})?(9\d{21})$/.exec(t);
    const u = impb ? impb[1] : t;
    const n = u.length;
    // 93/94/95 + 22 digits is a strong USPS shape. Other 9x numbers (92 especially) may be a USPS ID
    // on a FedEx Ground Economy or UPS Ground Saver shipment: ask what the label says.
    if (n === 22 && /^9[345]/.test(u)) return r('tracking', [c('usps', 'tracking')], true, u);
    if (n === 22 || n === 20 || n === 26) return r('tracking', [c('usps', 'tracking'), c('fedex', 'tracking'), c('ups', 'tracking'), other()], false, u, { question: 'What does the label or order say?' });
    // 12 digits: UPS, FedEx, an eBay order without hyphens, or something else. Ask.
    if (n === 12) return r('tracking', [c('fedex', 'tracking'), c('ups', 'tracking'), c('ebay', 'order', 'eBay order'), other()], false, u);
    if (n === 15 && u.startsWith('2000')) return storePick(u, 'walmart');
    if (n === 15) return r('tracking', [c('fedex', 'tracking'), other()], false, u);
    if (n === 13) return storePick(u, 'walmart');
    if (n === 10) return storePick(u, 'etsy');
    if (n === 9) return r('tracking', [c('ups', 'tracking'), other()], false, u);
  }
  return r('unknown', [], false, s);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_RE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/i;
const NUM_RE = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/;

/** First date in a snippet, as YYYY-MM-DD. A missing year is the latest one not after asOf. */
export function firstDate(text, asOf) {
  const a = MON_RE.exec(text), b = NUM_RE.exec(text);
  const pick = a && (!b || a.index <= b.index) ? 'a' : b ? 'b' : null;
  if (!pick) return null;
  let y, m, d;
  if (pick === 'a') { m = MONTHS.indexOf(a[1].slice(0, 3).toLowerCase()) + 1; d = +a[2]; y = a[3] ? +a[3] : null; }
  else { m = +b[1]; d = +b[2]; y = b[3] ? +b[3] : null; if (y && y < 100) y += 2000; }
  const ay = asOf ? +asOf.slice(0, 4) : new Date().getFullYear();
  if (!y) { y = ay; if (asOf && ymd(y, m, d) > asOf) y--; }
  const s = ymd(y, m, d);
  return isIsoDate(s) ? s : null;
}

const STOP = /\b(accepted|picked up|shipped|dropped off|arrived|departed|in transit|out for delivery|label created)\b/i;
/** Every distinct date that follows a keyword, each read from its own short window. */
function datesAfter(text, re, asOf) {
  const out = [];
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  for (const m of text.matchAll(g)) {
    let w = text.slice(m.index + m[0].length, m.index + m[0].length + 160);
    const stop = STOP.exec(w); if (stop && !re.test(stop[0])) w = w.slice(0, stop.index);
    const d = firstDate(w, asOf); if (d && !out.includes(d)) out.push(d);
  }
  return out;
}
export const mask = v => (v && v.length > 6 ? '••••' + v.slice(-4) : v || '');

/** Text with several words or lines → parse it as a tracking page; else a single number.
 *  Several numbers or several dates come back as choices, never silently the first. */
export function detect(raw, { asOf, pick } = {}) {
  const s = String(raw || '').trim();
  const isPage = /\n/.test(s) || s.split(/\s+/).length > 4;
  if (!isPage) return { ...detectNumber(s), page: false };
  const runs = (s.match(/\b\d[\d ]{9,30}\d\b/g) || []).map(x => x.replace(/ /g, ''));
  const seen = new Map();
  for (const tok of [...runs, ...s.split(/[^0-9A-Za-z#-]+/)].filter(x => x.length >= 10)) {
    const r = detectNumber(tok);
    if (r.candidates.length && !seen.has(r.value)) seen.set(r.value, r);
  }
  const all = [...seen.values()];
  const strong = all.filter(x => x.sure);
  const pool = strong.length ? strong : all;
  let found = pick ? all.find(x => x.value === pick) || null : pool.length === 1 ? pool[0] : null;
  const numbers = !found && pool.length > 1 ? pool.map(x => ({ value: x.value, label: `${x.candidates.length === 1 ? x.candidates[0].label + ' ' : ''}${x.kind === 'order' ? 'order' : 'tracking'} ${mask(x.value)}`.replace(/^./, ch => ch.toUpperCase()) })) : null;
  const named = /\bUSPS\b|Postal Service/i.test(s) ? 'usps' : /\bFedEx\b/i.test(s) ? 'fedex' : /\bUPS\b/.test(s) ? 'ups'
    : /\bAmazon\b/i.test(s) ? 'amazon' : /\beBay\b/i.test(s) ? 'ebay' : /\bEtsy\b/i.test(s) ? 'etsy' : /\bWalmart\b/i.test(s) ? 'walmart' : null;
  let candidates = found ? found.candidates : [], sure = found ? found.sure : false;
  if (named && candidates.some(x => x.id === named)) { candidates = candidates.filter(x => x.id === named); sure = true; }
  else if (named && !candidates.length && !numbers) { candidates = [c(named, 'page')]; sure = true; }
  const delivered = datesAfter(s, /(?<!(?:will be|expected|estimated|scheduled)\s)\bdelivered\b(?!\s+by)/i, asOf);
  const shipped = datesAfter(s, /\b(?:accepted at|picked up|shipped on|shipped|dropped off)\b/i, asOf);
  const deliveredDate = delivered.length === 1 ? delivered[0] : null;
  const shippedDate = shipped.length === 1 ? shipped[0] : null;
  const signature = /\bsigned (?:for )?by\b|signature (?:received|obtained|on file)/i.test(s);
  let scanStatus = delivered.length || /\bdelivered\b/i.test(s) ? 'delivered' : /out for delivery/i.test(s) ? 'out_for_delivery' : /in transit|on the way|on its way/i.test(s) ? 'in_transit' : null;
  if (/available for pickup|ready for pickup|held at/i.test(s) && !delivered.length) scanStatus = 'pickup_hold';
  return { ...(found || {}), kind: found ? found.kind : numbers ? 'multi' : 'page', value: found ? found.value : '', candidates, sure: sure && candidates.length === 1, page: true, named,
    numbers, deliveredDate, deliveredDates: delivered.length > 1 ? delivered : null, shippedDate, shippedDates: shipped.length > 1 ? shipped : null, signature, scanStatus };
}
