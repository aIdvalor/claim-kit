// Pure: the v3 answer screen. Composes evaluate() (src/claim.js) and buildPlan() (src/plan.js);
// it does not change their rules. Policy facts come only from data/entities.json.
// No I/O, no network, no model. v3.2: Aristotle copy-v3.1-review + Napoleon UX (2026-11-23).
import { evaluate, ebayTemplate, ebayMarked } from './claim.js';
import { deliveryEvidence, supportedTemplate, canAskDelivery } from './delivery-draft.js';
import { buildPlan, shortDate, daysBetween } from './plan.js';
import { addDays, addMonths, addBusinessDays, addWaitHours, fmtDate, isIsoDate } from './dates.js';
import { NAMES, CARRIERS } from './detect.js';

// "2–3 days ago" is a range. The stored date is the conservative earlier end (3 days ago).
// That date is approximate: never an exact deadline in the H1, and never a calendar event.
export const DATE_PRESETS = [
  ['today', 0, 'given'],
  ['yesterday', 1, 'given'],
  ['2–3 days ago', 3, 'approx'],
];

// ---------- who carried it vs who to contact (red-team item 3) ----------
/** Contact = the store or marketplace if known, else the carrier, else the store. */
export function route({ carrierId, sellerId } = {}) {
  return sellerId || carrierId || 'store';
}
// Carrier notes live in entities.json (recipient_note, verified 2026-11-23 on each official page).
function routeNote(e, contactId, carrierId, name) {
  if (carrierId && carrierId !== contactId && carrierId !== 'amazon') return `${NAMES[carrierId]} carried it. Start with ${name}.`;
  return (e && e.recipient_note && e.recipient_note.text) || '';
}

// ---------- where the draft goes (red-team item 6) ----------
const CHANNEL = {
  usps: 'the USPS Missing Mail search form', ups: 'the UPS claim form', fedex: 'FedEx’s missing-package report',
  amazon: 'Amazon’s Customer Service chat', walmart: 'Walmart’s “Chat with us”', store: 'the store’s contact form or email',
};
const SELLER_CHANNEL = { ebay: 'eBay’s message to the seller', etsy: 'Etsy’s “Help with order” message' };
const STEP_IN_CHANNEL = { ebay: 'eBay’s “Ask eBay to step in” form', etsy: 'Etsy’s case form' };

// ---------- what each date means (red-team item 2) ----------
const ANCHOR_PHRASE = { scheduled_delivery: 'the scheduled delivery date', delivered: 'the day it was marked delivered', estimated_delivery: 'the estimated delivery date', shipped: 'the mailing date' };
const ANCHOR_LABEL = { scheduled_delivery: 'Scheduled delivery', delivered: 'Marked delivered', estimated_delivery: 'Estimated delivery' };
export const dateLabel = e => (e && ANCHOR_LABEL[e.claim_window_anchor]) || 'Marked delivered';

// ---------- drafts write around missing info (red-team item 7) ----------
/** Drop unknown dates and actions the user hasn't confirmed. No invented "I checked with neighbors". */
export function cleanDraft(t) {
  return t
    .replace(/I have (?:looked|checked|verified)[^.]*?,? and I have not received (the (?:package|item))\./g, 'I have not received $1.')
    .replace(/ ?I waited 48 hours after that status[^.]*\./g, '')
    .replace(/ I will provide the mailing receipt and proof of value if asked\./g, '')
    .replace(/,? and what I have checked/g, '')
    .replace(/,? (?:mailed|shipped) on \[mailing date\]/g, '')
    .replace(/ on \[(?:delivered|estimated delivery) date\]/g, '')
    .replace(/The estimated(?: or actual)? delivery date was \[estimated delivery date\](?:\. |, and )(\w)/g, (_, ch) => ch.toUpperCase())
    .replace(/,? \(?tracking \[tracking number\]\)?/g, '')
    .replace(/ {2,}/g, ' ');
}
function fields(i, asOf) {
  return {
    name: '[your name]', address: '[delivery address]',
    tracking: i.tracking || '[tracking number]', order: i.order || '[order number]',
    shipped_date: i.shippedDate ? fmtDate(i.shippedDate) : '[mailing date]',
    delivered_date: i.deliveredDate ? fmtDate(i.deliveredDate) : '[delivered date]',
    estimated_delivery_date: i.deliveredDate ? fmtDate(i.deliveredDate) : '[estimated delivery date]',
    as_of: fmtDate(asOf), deadline: '[deadline]', wait_until: '[date]',
  };
}
const fill = (t, f) => t.replace(/\[([a-z_]+)\]/g, (_, k) => f[k] ?? `[${k}]`);
function message(e, when, i, asOf, channel) {
  const t = (e.templates || []).find(x => x.when === when) || (e.templates || []).find(x => x.when === 'first_contact');
  if (!t) return null;
  const f = fields(i, asOf);
  const next = supportedTemplate(e, t, i, f, false, asOf).t;
  let body = cleanDraft(fill(next.body, f));
  if (!i.tracking) {
    if (e.id === 'usps') body = body.replace('I am writing about an item with', 'I am writing about an item');
    if (e.id === 'ups') body = body.replace('I am writing about UPS.', 'I am writing about a UPS package.');
    if (e.id === 'fedex') body = body.replace('I am writing about FedEx,', 'I am writing about a FedEx package,').replace('I am writing about FedEx.', 'I am writing about a FedEx package.');
  }
  return { subject: cleanDraft(fill(next.subject, f)), body, url: e.file_url || e.source_url, channel };
}
// Generic messages for stores with no row, Walmart, and damage.
function genericMessage(kind, name, i, channel, entity = null, asOf) {
  const ref = i.order ? 'order ' + i.order : i.tracking ? 'the package with tracking ' + i.tracking : 'my order [order number]';
  const ev = deliveryEvidence(entity, i);
  const on = ev.deliveredDate ? ' on ' + fmtDate(ev.deliveredDate) : '';
  const sched = ev.scheduledDate ? 'The scheduled delivery date ' + (asOf && ev.scheduledDate > asOf ? 'is ' : 'was ') + fmtDate(ev.scheduledDate) + '. ' : '';
  const damage = ev.deliveredDate ? 'It was delivered' + on + ', but it arrived damaged.'
    : ev.delivered ? 'Tracking shows the item as delivered, but it arrived damaged.' : 'It arrived damaged.';
  const missing = ev.delivered
    ? sched + 'Tracking shows it delivered' + on + ' to [delivery address], but I have not received it.'
    : sched + 'I have not received the package.';
  const middle = kind === 'damaged' ? damage : missing;
  const request = kind === 'damaged' ? 'Please let me know how to get a replacement or a refund.'
    : 'Please let me know how to get a replacement or a refund, or what you need from me.';
  const body = ['Hello,', 'I am writing about ' + ref + '. ' + middle, request, 'Thank you,\n[your name]'].join('\n\n');
  return { subject: kind === 'damaged' ? 'Damaged package, ' + ref : 'Missing package, ' + ref, body, url: null, channel };
}

function ebayGenericMessage(kind, name, i, channel) {
  const ref = i.order ? `order ${i.order}` : i.tracking ? `the package with tracking ${i.tracking}` : 'my order [order number]';
  const on = i.deliveredDate ? ` on ${fmtDate(i.deliveredDate)}` : '';
  const body = kind === 'damaged'
    ? `Hello,\n\nI am writing about ${ref}. ${on ? `It was delivered${on}, but it arrived damaged.` : 'It arrived damaged.'} I have kept the item and the packaging, and I can send photos.\n\nPlease let me know how to get a replacement or a refund.\n\nThank you,\n[your name]`
    : `Hello,\n\nI am writing about ${ref}. Tracking shows it delivered${on} to [delivery address], but I have not received it.\n\nPlease let me know how to get a replacement or a refund, or what you need from me.\n\nThank you,\n[your name]`;
  return { subject: kind === 'damaged' ? `Damaged package, ${ref}` : `Missing package, ${ref}`, body, url: null, channel };
}

const VERB = { usps: 'Start a USPS Missing Mail search', ups: 'File a UPS claim', fedex: 'Report it missing to FedEx', amazon: 'Contact Amazon', ebay: 'Message the seller on eBay', etsy: 'Message the seller on Etsy', walmart: 'Chat with Walmart' };
const sellerWait = e => e.seller_contact_wait_business_days ? `${e.seller_contact_wait_business_days} business days` : `${e.seller_contact_wait_hours || 48} hours`;
// One-line "why" per path, each restating a field in entities.json.
function why(e) {
  if (e.requires_seller_contact) return `${e.name} asks you to message the seller first, then wait ${sellerWait(e)} before it steps in.`;
  if (e.kind === 'marketplace') return `${e.name} handles missing deliveries, even when a carrier dropped it off.`;
  if (e.id === 'usps') return 'USPS starts a Missing Mail search 7 days after mailing, insured or not.';
  return `${e.name} carried it and handles claims. The shipper can file too.`;
}
/** The published rule, stated without a date (used when the date is guessed or unknown). */
function ruleText(e) {
  const n = e.claim_window_days != null ? `${e.claim_window_days} days` : `${e.claim_window_months} months`;
  const of = ANCHOR_PHRASE[e.claim_window_anchor];
  if (e.id === 'amazon' && !(typeof e.wait_hours === 'number' && e.wait_hours > 0)) return 'Check Amazon’s page before you start. Contact within ' + n + ' of the expected delivery date.';
  if (e.id === 'amazon') return `Give it ${e.wait_hours} hours after it’s marked delivered. Contact within ${n} of the expected delivery date.`;
  if (e.id === 'ebay') return `Message the seller within 30 days of the estimated or actual delivery date. If they don’t fix it, you can ask eBay to step in 3 business days later.`;
  if (e.id === 'etsy') return `Message the seller with Help with order first. You can do this now. For an item you have not received, wait ${e.non_delivery_case ? e.non_delivery_case.days_after_estimated_delivery : 7} days after the maximum estimated delivery date and 48 hours after that message, whichever ends later. The earlier deadline is ${n} from the estimated delivery date. Follow the date Etsy shows on your order.`;
  return `File within ${n} of ${of}.`;
}
function waitReason(e) {
  if (typeof e.wait_hours === 'number' && e.wait_hours > 0) {
    return e.name + ' says a package can be marked delivered up to ' + e.wait_hours + ' hours before it arrives.';
  }
  if (e.id === 'ebay') return 'eBay lets you report an item that has not arrived once the estimated or actual delivery date has passed.';
  const anchor = ANCHOR_PHRASE[e.wait_anchor];
  return anchor
    ? e.name + '’s process starts from ' + anchor + '. Check ' + e.name + '’s page before you start.'
    : 'Check ' + e.name + '’s page to see when you can start.';
}

const ETSY_ORDER_DATE = 'Follow the date Etsy shows on your order.';
function etsyMessage(e, when, i, asOf, channel, estimated) {
  const m = message(e, when, i, asOf, channel);
  if (m && when === 'delivery_update' && estimated) {
    m.body = m.body.replace('\n\nThank you,', '\n\nThe estimated delivery date is ' + fmtDate(estimated) + '.\n\nThank you,');
  }
  return m;
}

function ebayMessage(e, i, asOf, escalate = false) {
  const t = ebayTemplate(e, { ...i, estimatedDeliveryDate: i.deliveredDate }, fields(i, asOf), asOf, escalate);
  if (!t) return null;
  return { subject: cleanDraft(t.subject), body: cleanDraft(t.body), url: e.file_url || e.source_url,
    channel: t.when !== 'seller_contact' ? STEP_IN_CHANNEL.ebay : SELLER_CHANNEL.ebay };
}

const DAMAGE_TIP = 'Keep the item and the box. Take photos before you send this.';
const USPS_NEED_SHIPPED = 'A Missing Mail search can start 7 days after mailing. For most insured mail, file the claim between 15 and 60 days after mailing.';
const WALMART_WHY = 'If a carrier shipped the package, Walmart asks you to wait 2 business days. If Walmart delivered it to your door, check the delivery photo, then chat.';
const WALMART_RULE = 'If a carrier shipped it, wait 2 business days after it’s marked delivered.';
const EBAY_STEP_IN = 'No fix in 3 business days? You can ask eBay to step in for 21 business days after you reported it.';

const exactExpected = i => i.expectedDateSource !== 'approx' && i.expectedDateSource !== 'guess' && isIsoDate(i.expectedDeliveryDate);

/**
 * @param {{entityId:string, carrierId?:string, sellerId?:string, problem?:'missing'|'damaged', deliveredDate?:string,
 *          dateSource?:'given'|'page'|'guess'|'approx', expectedDeliveryDate?:string, expectedDateSource?:string,
 *          shippedDate?:string, tracking?:string, order?:string, signature?:boolean, scanStatus?:string}} i
 */
export function answer(i, table, asOf) {
  const base = baseAnswer(i, table, asOf);
  if (i.deliveryReply !== 'yes' || !base.message) return base;
  const e = [...(table.entities || []), ...(table.contact_rows || [])].find(x => x.id === i.entityId);
  if (!canAskDelivery(e, i)) return base;
  // Only the draft uses the person's answer. No date is added and the advice stays as it was.
  const updated = baseAnswer({ ...i, confirmedDeliveryScan: true }, table, asOf);
  return { ...base, message: updated.message };
}

function baseAnswer(i, table, asOf) {
  // GUARD (red-team item 2): a guessed date never produces an exact deadline, a reminder, or a date in the draft.
  // An approximate range ("2–3 days ago") keeps a conservative date for "by about" wording, but is not exact.
  const approx = i.dateSource === 'approx' && isIsoDate(i.deliveredDate);
  if (!approx && (i.dateSource === 'guess' || !isIsoDate(i.deliveredDate))) {
    i = { ...i, deliveredDate: undefined, dateSource: i.dateSource === 'approx' ? 'guess' : (i.dateSource || 'guess') };
  }
  const a = answerInner(i, table, asOf);
  if (!approx) return a;
  const soft = softenApprox(a, asOf);
  // The conservative date is for "by about" only — don't write it into the draft as a fact.
  const undated = answerInner({ ...i, deliveredDate: undefined, dateSource: 'guess' }, table, asOf);
  if (undated.message) soft.message = undated.message;
  if (i.entityId === 'etsy' && i.problem !== 'damaged' && a.caseOpens && i.contactedSellerOn) {
    soft.h1 = 'Check the date on your Etsy order';
  }
  return soft;
}

function answerInner(i, table, asOf) {
  const rows = [...(table.entities || []), ...(table.contact_rows || [])];
  const e = rows.find(x => x.id === i.entityId);
  const name = e ? e.name : (NAMES[i.entityId] || 'the seller');
  const Name = name === 'the store' ? 'The store' : name;
  const carrierId = i.carrierId !== undefined ? i.carrierId : (CARRIERS.includes(i.entityId) && i.entityId !== 'amazon' ? i.entityId : null);
  const base = { entityId: i.entityId, name, carrierId, carrier: carrierId ? NAMES[carrierId] : null, routeNote: routeNote(e, i.entityId, carrierId, name),
    source: e ? { url: e.source_url, lastVerified: e.last_verified } : null, dateSource: i.dateSource || 'given', dateKnown: !!i.deliveredDate, dateLabel: dateLabel(e), tip: null, reminders: [],
    expectedDeliveryDate: exactExpected(i) ? i.expectedDeliveryDate : null, ruleText: e ? (e.id === 'etsy' && i.problem === 'damaged' ? 'Check Etsy’s page for damage rules' : ruleText(e)) : null };
  const rem = (kind, date, title) => date && isIsoDate(date) && date >= asOf ? { kind, date, title, url: e ? e.file_url || e.source_url : '' } : null;
  const done = a => { a.reminders = a.reminders.filter(Boolean); a.ics = a.reminders[0] || null; return a; };

  const etsyMissing = e && e.id === 'etsy' && !!e.non_delivery_case && i.problem !== 'damaged'
    && !['not_as_described', 'late_arrival'].includes(i.problem);
  const etsyTransit = etsyMissing && (i.scanStatus === 'in_transit' || i.scanStatus === 'out_for_delivery');
  if (i.scanStatus && i.scanStatus !== 'delivered' && !etsyTransit) {
    const pickup = i.scanStatus === 'pickup_hold';
    return done({ ...base, kind: 'not_yet', h1: pickup ? 'It’s waiting at a pickup point' : 'It isn’t marked delivered yet',
      why: pickup ? 'Pick it up, or ask the location to confirm it is still there.' : 'Tracking still shows it on the way. Come back after the expected delivery date.', message: null, dateLine: null });
  }

  // Damage (red-team item 5): no waits, ever. Photos advice sits above the draft.
  if (i.problem === 'damaged' || !e || e.kind === 'contact_only') {
    const damaged = i.problem === 'damaged';
    const usesWindow = e && e.kind !== 'contact_only' && damaged && /damag/i.test(JSON.stringify(e.steps || []));
    let dateLine = null, deadline = null;
    if (usesWindow) {
      const p = i.deliveredDate || e.claim_window_anchor === 'shipped' ? buildPlan({ ...i, scanStatus: 'delivered' }, table, asOf) : {};
      deadline = p.deadline || null;
      dateLine = deadline ? { text: `File by ${shortDate(deadline)}`, state: asOf > deadline ? 'closed' : 'ready', usesDelivered: e.claim_window_anchor !== 'shipped' }
        : { text: e.claim_window_anchor === 'shipped' && !i.shippedDate ? `File within ${e.claim_window_months ? e.claim_window_months + ' months' : e.claim_window_days + ' days'} of the mailing date.` : ruleText(e), state: 'rule', needsShipped: e.claim_window_anchor === 'shipped' && !i.shippedDate };
    } else if (e && e.kind !== 'contact_only' && damaged) {
      dateLine = { text: `Check ${name}’s page for damage rules`, state: 'rule' };
    } else if (e && e.kind === 'contact_only' && !damaged) {
      return done(walmartLike(e, i, asOf, base, rem));
    } else {
      dateLine = { text: `No deadline on file. Check ${name}’s help page.`, state: 'rule' };
    }
    const channel = CHANNEL[i.entityId] || (SELLER_CHANNEL[i.entityId]) || CHANNEL.store;
    const whyText = !e ? `We don’t have ${name}’s rules on file. ${Name} sold it, so start there.`
      : e.kind === 'carrier' ? why(e) : `${Name} sold it, so start there.`;
    const draft = e && e.id === 'ebay' ? ebayGenericMessage(damaged ? 'damaged' : 'missing', name, i, channel)
      : genericMessage(damaged ? 'damaged' : 'missing', name, i, channel, e || null, asOf);
    if (damaged && e && e.id === 'ebay') {
      const knownDelivered = ebayMarked(i) && i.dateSource === 'page' && isIsoDate(i.deliveredDate);
      const damage = knownDelivered
        ? 'Tracking shows the item as delivered on ' + fmtDate(i.deliveredDate) + ', but it arrived damaged.'
        : ebayMarked(i) ? 'Tracking shows the item as delivered, but it arrived damaged.' : 'It arrived damaged.';
      const original = i.deliveredDate ? 'It was delivered on ' + fmtDate(i.deliveredDate) + ', but it arrived damaged.' : 'It arrived damaged.';
      draft.body = draft.body.replace(original, damage).replace(' I have kept the item and the packaging, and I can send photos.', '');
    }
    return done({ ...base, kind: damaged ? 'damaged' : 'no_row', h1: `Contact ${name} ${damaged ? 'about the damage' : 'first'}`, why: whyText, tip: damaged ? DAMAGE_TIP : null,
      message: draft, dateLine, deadline,
      reminders: [rem('deadline', deadline, `${Name}: damage claim deadline`)] });
  }

  const sig = i.signature ? 'signature' : 'first_contact';
  const firstChannel = SELLER_CHANNEL[e.id] || CHANNEL[e.id];
  // Carrier rows anchored on the mailing date: without it, state the rule, never a guessed date.
  if (e.claim_window_anchor === 'shipped' && !i.shippedDate) {
    const rule = e.id === 'usps' ? USPS_NEED_SHIPPED : `File within ${e.claim_window_months} months of the ship date.`;
    return done({ ...base, kind: 'needs_shipped', h1: VERB[e.id], why: why(e), dateLine: { text: rule, state: 'rule', needsShipped: true }, ruleText: rule,
      message: message(e, sig, i, asOf, firstChannel) });
  }
  // Amazon: 48h wait is from marked-delivered; the 30-day contact window is only from an expected delivery date.
  if (e.id === 'amazon') return done(amazonAnswer(e, i, asOf, base, rem, firstChannel, sig));
  // Delivered-anchored rows with no known date: the rule, no exact deadline, no reminder.
  if (etsyMissing && !i.deliveredDate) {
    return done({ ...base, kind: 'rule', h1: i.contactedSellerOn ? 'Check the date on your Etsy order' : VERB.etsy + ' now',
      why: etsyReason(e), dateLine: { text: ruleText(e), state: 'rule', usesDelivered: true },
      source: { ...base.source, additionalUrl: e.non_delivery_case.source_url },
      message: etsyMessage(e, 'delivery_update', i, asOf, SELLER_CHANNEL.etsy, null) });
  }
  if (e.claim_window_anchor !== 'shipped' && !i.deliveredDate) {
    return done({ ...base, kind: 'rule', h1: VERB[e.id], why: why(e), dateLine: { text: ruleText(e), state: 'rule', usesDelivered: true },
      message: e.id === 'ebay' ? ebayMessage(e, i, asOf) : message(e, e.requires_seller_contact ? 'seller_contact' : sig, i, asOf, firstChannel) });
  }

  const p = buildPlan({ ...i, estimatedDeliveryDate: i.deliveredDate, scanStatus: etsyTransit ? i.scanStatus : 'delivered' }, table, asOf);
  const o = p.out;
  if (o.outcome === 'invalid_input') return done({ ...base, kind: 'invalid', h1: 'Check the date', why: o.headline, message: null, dateLine: null });
  const usesDelivered = e.claim_window_anchor !== 'shipped';
  const left = n => n === 0 ? 'last day' : `${n} day${n === 1 ? '' : 's'} left`;

  if (etsyMissing && (o.caseOpens || o.outcome === 'closed')) {
    return done(etsyAnswer(e, i, asOf, base, rem, o));
  }
  if (o.outcome === 'closed') {
    return done({ ...base, kind: 'closed', h1: `${name}’s deadline passed on ${shortDate(o.deadline)}`, why: `You can still contact ${name} directly.`,
      dateLine: { text: `Deadline was ${shortDate(o.deadline)}`, state: 'closed', usesDelivered }, message: null, deadline: o.deadline });
  }
  if (e.id === 'usps') {
    const opens = addDays(i.shippedDate, e.missing_mail_search.days_from_mailing);
    const now = asOf >= opens;
    return done({ ...base, kind: now ? 'ready' : 'wait', h1: now ? `${VERB.usps} now` : `Wait until ${shortDate(opens)}, then start a USPS search`,
      why: why(e), dateLine: { text: `Insurance claims ${asOf < o.waitUntil ? 'open ' + shortDate(o.waitUntil, false) + ', ' : ''}close ${shortDate(o.deadline, false)} · ${left(daysBetween(asOf, o.deadline))}`, state: now ? 'ready' : 'wait', usesDelivered: false },
      message: message(e, sig, i, asOf, CHANNEL.usps), held: now ? null : opens, deadline: o.deadline, ruleText: USPS_NEED_SHIPPED,
      reminders: [now ? null : rem('contact', opens, 'Start the USPS Missing Mail search'), rem('deadline', o.deadline, 'USPS insurance claim deadline')] });
  }
  if (o.outcome === 'wait') {
    return done({ ...base, kind: 'wait', h1: `Wait until ${shortDate(o.waitUntil)}, then ${VERB[e.id].replace(/^C/, 'c')}`,
      why: waitReason(e),
      dateLine: { text: `Then contact by ${shortDate(o.deadline)} · ${left(daysBetween(asOf, o.deadline))}`, state: 'wait', usesDelivered },
      message: e.id === 'ebay' ? ebayMessage(e, i, asOf) : message(e, sig, i, asOf, firstChannel), held: o.waitUntil, deadline: o.deadline,
      reminders: [rem('contact', o.waitUntil, `Contact ${name} about the missing package`), rem('deadline', o.deadline, `${name}: last day to ask for help`)] });
  }
  if (o.outcome === 'contact_seller') {
    const stepIn = e.seller_contact_wait_business_days ? addBusinessDays(asOf, e.seller_contact_wait_business_days) : addDays(asOf, Math.ceil((e.seller_contact_wait_hours || 48) / 24));
    const dateLine = e.id === 'ebay'
      ? { text: EBAY_STEP_IN, state: 'ready', usesDelivered }
      : { text: `No fix in ${sellerWait(e)}? You can open a case until ${shortDate(o.deadline)}`, state: 'ready', usesDelivered };
    const reminders = e.id === 'ebay'
      ? [stepIn <= o.deadline ? rem('contact', stepIn, `Ask ${name} to step in if the seller hasn’t fixed it`) : null, rem('deadline', o.deadline, `Last day to message the seller on ${name}`)]
      : [stepIn <= o.deadline ? rem('contact', stepIn, `Ask ${name} to step in if the seller hasn’t fixed it`) : null, rem('deadline', o.deadline, `${name}: last day to ask for help`)];
    return done({ ...base, kind: 'ready', h1: `${VERB[e.id]} now`, why: why(e), dateLine,
      message: e.id === 'ebay' ? ebayMessage(e, i, asOf) : message(e, 'seller_contact', i, asOf, SELLER_CHANNEL[e.id]), deadline: o.deadline, reminders });
  }
  // eBay after the seller wait: step-in is open for 21 business days after the report — not estimated+30.
  if (e.id === 'ebay') {
    return done({ ...base, kind: 'ready', h1: 'Ask eBay to step in', why: why(e),
      dateLine: { text: EBAY_STEP_IN, state: 'ready', usesDelivered },
      message: ebayMessage(e, i, asOf, o.outcome === 'ready'), deadline: null,
      reminders: [] });
  }
  const d = o.deadline;
  return done({ ...base, kind: 'ready', h1: d ? `${VERB[e.id]} by ${shortDate(d)}` : `${VERB[e.id]} now`, why: why(e),
    dateLine: d ? { text: `${left(daysBetween(asOf, d))} · File by ${shortDate(d)}`, state: daysBetween(asOf, d) <= 7 ? 'urgent' : 'ready', usesDelivered } : null,
    message: message(e, sig, i, asOf, e.requires_seller_contact ? STEP_IN_CHANNEL[e.id] : CHANNEL[e.id]), deadline: d,
    reminders: [rem('deadline', d, `${name}: deadline for the missing package`)] });
}

function etsyReason(e) {
  return 'Etsy asks you to message the seller first through Help with order. For an item you have not received, Etsy’s seller help page says to wait '
    + e.non_delivery_case.days_after_estimated_delivery
    + ' days after the maximum estimated delivery date and 48 hours after that message. Etsy’s buyer help page lists only the estimated delivery date and 48 hours, so this tool uses the longer wait.';
}

/** Etsy: the seller can be messaged now; only a non-delivery case waits for both periods. */
function etsyAnswer(e, i, asOf, base, rem, o) {
  const deadline = o.deadline;
  const source = { ...base.source, additionalUrl: e.non_delivery_case.source_url };
  if (o.outcome === 'closed') {
    return { ...base, source, kind: 'closed', h1: 'Etsy’s deadline passed on ' + shortDate(deadline), why: 'You can still contact Etsy directly.',
      tip: ETSY_ORDER_DATE, dateLine: { text: 'Deadline was ' + shortDate(deadline), state: 'closed', usesDelivered: true }, deadline, message: null };
  }
  const contacted = !!i.contactedSellerOn;
  const ready = o.outcome === 'ready';
  const opens = o.caseOpens;
  const marked = i.deliveryScanConfirmed !== undefined ? i.deliveryScanConfirmed : i.scanStatus === 'delivered';
  let h1, text, when, channel;
  const oneDay = opens === deadline;
  const oneDayText = (contacted ? 'You' : 'If you message the seller today, you') + ' have one day to open a case yourself: ' + shortDate(opens)
    + '. Check your Etsy order ' + (asOf === opens ? 'today' : 'that day') + '.';
  if (ready) {
    h1 = 'Open an Etsy case yourself by ' + shortDate(deadline);
    text = oneDay ? oneDayText : 'You can open a case yourself now · Last day ' + shortDate(deadline);
    when = i.signature ? 'signature' : 'first_contact';
    channel = STEP_IN_CHANNEL.etsy;
  } else {
    h1 = contacted ? 'Give the Etsy seller time to respond' : VERB.etsy + ' now';
    if (opens > deadline) {
      h1 = contacted ? 'Check the dates on your Etsy order' : VERB.etsy + ' now';
      text = 'The 48-hour wait ' + (contacted ? 'after your message' : 'if you message today') + ' ends after the deadline on ' + shortDate(deadline) + '. Check with Etsy before opening a case.';
    } else if (oneDay) {
      text = oneDayText;
    } else {
      text = (contacted ? 'You' : 'If you message the seller today, you') + ' can open a case yourself from ' + shortDate(opens) + ' · Last day ' + shortDate(deadline);
    }
    when = asOf <= i.deliveredDate ? 'delivery_update' : 'seller_contact';
    channel = SELLER_CHANNEL.etsy;
  }
  const contactReminder = !ready && opens <= deadline
    ? rem('contact', opens, oneDay
        ? 'You have one day to open a case yourself: ' + shortDate(opens) + '. Check your Etsy order that day.'
        : 'You can open a case yourself from ' + shortDate(opens) + ' · Last day ' + shortDate(deadline))
    : null;
  const deadlineReminder = rem('deadline', deadline, opens > deadline ? 'Etsy: last day to open a non-delivery case'
    : oneDay ? 'Etsy: you have one day to open a case yourself'
    : 'Etsy: last day to open a non-delivery case yourself');
  for (const r of [contactReminder, deadlineReminder]) {
    if (!r) continue;
    r.description = 'Etsy non-delivery cases need ' + e.non_delivery_case.days_after_estimated_delivery
      + ' days after the maximum estimated delivery date and 48 hours after a Help with order message to the seller. '
      + (opens <= deadline ? 'If the seller has not fixed it and you’re eligible, open the case yourself. ' : '')
      + ETSY_ORDER_DATE + ' Made by Claim kit on this device.';
    if (r.kind === 'contact') r.label = 'Remind me when I can open an Etsy case myself';
  }
  const draftEntity = marked && (when === 'seller_contact' || when === 'first_contact') && e.templates.some(t => t.id === (when === 'seller_contact' ? 'etsy-seller-marked' : 'etsy-first-marked'))
    ? { ...e, templates: e.templates.filter(t => t.id === (when === 'seller_contact' ? 'etsy-seller-marked' : 'etsy-first-marked')) } : e;
  return { ...base, source, kind: 'ready', h1, why: etsyReason(e), tip: ETSY_ORDER_DATE,
    dateLine: { text, state: opens >= deadline ? 'urgent' : ready ? 'ready' : 'wait', usesDelivered: true },
    message: etsyMessage(draftEntity, when, i, asOf, channel, i.deliveredDate),
    held: null, caseOpens: opens, deadline,
    reminders: [contactReminder, deadlineReminder] };
}

/** Amazon: 48h wait from marked-delivered; 30-day contact-by only from an expected delivery date. */
function amazonAnswer(e, i, asOf, base, rem, firstChannel, sig) {
  const marked = isIsoDate(i.deliveredDate) ? i.deliveredDate : null;
  const expected = exactExpected(i) ? i.expectedDeliveryDate : null;
  const waitUntil = marked ? addWaitHours(marked, e.wait_hours) : null;
  const waiting = !!(waitUntil && asOf < waitUntil);
  const deadline = expected ? addDays(expected, e.claim_window_days) : null;
  const closed = !!(deadline && asOf > deadline);
  const rule = ruleText(e);
  const left = n => n === 0 ? 'last day' : `${n} day${n === 1 ? '' : 's'} left`;
  const msg = message(e, sig, i, asOf, firstChannel);
  if (closed) {
    return { ...base, kind: 'closed', h1: `${e.name}’s deadline passed on ${shortDate(deadline)}`, why: `You can still contact ${e.name} directly.`,
      dateLine: { text: `Deadline was ${shortDate(deadline)}`, state: 'closed', usesDelivered: true }, message: null, deadline, ruleText: rule };
  }
  if (!marked && !expected) {
    return { ...base, kind: 'rule', h1: VERB.amazon, why: why(e), dateLine: { text: rule, state: 'rule', usesDelivered: true },
      message: msg, ruleText: rule };
  }
  if (waiting) {
    return { ...base, kind: 'wait', h1: `Wait until ${shortDate(waitUntil)}, then contact Amazon`,
      why: waitReason(e),
      dateLine: { text: deadline ? `Then contact by ${shortDate(deadline)} · ${left(daysBetween(asOf, deadline))}` : rule, state: deadline ? 'wait' : 'rule', usesDelivered: true },
      message: msg, held: waitUntil, deadline, ruleText: rule,
      reminders: [rem('contact', waitUntil, `Contact ${e.name} about the missing package`), rem('deadline', deadline, `${e.name}: last day to ask for help`)] };
  }
  return { ...base, kind: 'ready', h1: deadline ? `Contact Amazon by ${shortDate(deadline)}` : VERB.amazon, why: why(e),
    dateLine: { text: deadline ? `${left(daysBetween(asOf, deadline))} · Contact by ${shortDate(deadline)}` : rule, state: deadline ? (daysBetween(asOf, deadline) <= 7 ? 'urgent' : 'ready') : 'rule', usesDelivered: true },
    message: msg, deadline, ruleText: rule,
    reminders: [rem('deadline', deadline, `${e.name}: last day to ask for help`)] };
}

/** Contact-only rows (Walmart): a verified wait for shipping orders, no published deadline. */
function walmartLike(e, i, asOf, base, rem) {
  const w = e.missing_wait;
  const until = i.deliveredDate ? addBusinessDays(i.deliveredDate, w.shipping_orders_business_days) : null;
  const waiting = until && asOf < until;
  return {
    ...base, kind: waiting ? 'wait' : until ? 'ready' : 'rule',
    h1: waiting ? `Wait until ${shortDate(until)}, then chat with ${e.name}` : until ? `${VERB[e.id] || 'Contact ' + e.name} now` : VERB[e.id] || `Contact ${e.name}`,
    why: WALMART_WHY, held: waiting ? until : null, ruleText: WALMART_RULE,
    dateLine: { text: until ? `No deadline on file. Check ${e.name}’s help page.` : WALMART_RULE, state: 'rule', usesDelivered: true },
    message: genericMessage('missing', e.name, i, CHANNEL[e.id] || CHANNEL.store, e, asOf),
    reminders: [waiting ? rem('contact', until, `Contact ${e.name} about the missing package`) : null],
  };
}

/** "2–3 days ago" is a range: keep the published rule, label any computed date "by about" / "until about", no calendar event. */
function softenApprox(a, asOf) {
  if (a.entityId === 'etsy' && a.kind === 'damaged') {
    const text = 'Check Etsy’s page for damage rules';
    return { ...a, ruleText: text, dateLine: { ...a.dateLine, text, state: 'rule' }, held: null, reminders: [], ics: null, dateApprox: true, dateKnown: true };
  }
  if (a.entityId === 'etsy' && a.caseOpens) {
    return { ...a, kind: 'rule', h1: VERB.etsy,
      dateLine: { text: a.ruleText + ' Open a case yourself by about ' + shortDate(a.deadline) + '.', state: 'rule', usesDelivered: true },
      held: null, caseOpens: null, deadline: null, reminders: [], ics: null, dateApprox: true, dateKnown: true };
  }
  const about = a.held && asOf < a.held ? a.held : a.deadline;
  const prep = a.held && asOf < a.held ? 'Until about' : 'By about';
  const rule = a.ruleText || (a.dateLine && a.dateLine.state === 'rule' ? a.dateLine.text : null);
  const suffix = about ? ` ${prep} ${shortDate(about)}.` : '';
  const text = (rule || (a.dateLine && a.dateLine.text) || '').replace(/\s+/g, ' ').trim();
  const alreadyAbout = /about /i.test(text);
  const dateLine = a.dateLine ? { ...a.dateLine, text: alreadyAbout ? text : (text + suffix).trim(), state: 'rule' } : (suffix ? { text: suffix.trim(), state: 'rule' } : null);
  let h1 = VERB[a.entityId] || a.h1;
  if (a.kind === 'closed') h1 = `${a.name}’s deadline may have passed`;
  if (a.kind === 'damaged') h1 = a.h1.replace(/ by .*| until .*$/, '');
  if (a.kind === 'no_row' || a.kind === 'needs_shipped' || a.kind === 'not_yet' || a.kind === 'invalid') h1 = a.h1;
  return { ...a, kind: a.kind === 'closed' ? 'closed' : (a.kind === 'wait' ? 'rule' : a.kind), h1, dateLine, held: null, reminders: [], ics: null, dateApprox: true, dateKnown: true };
}

/** GUARD: does the main advice change across the date presets? */
export function dateSensitive(i, table, asOf) {
  const kinds = new Set(DATE_PRESETS.map(([, n]) => {
    const a = answer({ ...i, dateSource: 'given', deliveredDate: addDays(asOf, -n) }, table, asOf);
    return answerKey(a);
  }));
  return kinds.size > 1;
}
const DOW = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun),/;
/** True when setting a precise date would name an exact deadline or wait-until day (including UPS-style paths). */
export function dateUnlocksExact(i, table, asOf) {
  const probe = answer({
    ...i,
    dateSource: 'given',
    deliveredDate: isIsoDate(i.deliveredDate) ? i.deliveredDate : addDays(asOf, -1),
    shippedDate: i.shippedDate || (i.entityId === 'usps' || i.entityId === 'fedex' ? addDays(asOf, -10) : i.shippedDate),
  }, table, asOf);
  const blob = `${probe.h1} ${probe.dateLine ? probe.dateLine.text : ''}`;
  return !!(probe.deadline || probe.held || probe.reminders.length || DOW.test(blob) || / by | until /i.test(probe.h1));
}
/** The advice without its dates: "File a UPS claim by Thu, Jan 21, 2027" and "File a UPS claim" are the same advice. */
export const answerKey = a => a.h1.replace(/ by .*| until .*| now$/, '');
export { addMonths };
