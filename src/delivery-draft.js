// Shared evidence rule for message drafts. A default scan is not evidence of delivery.
import { isIsoDate, fmtDate } from './dates.js';

export function scanWasConfirmed(i) {
  if (i.scanStatus && i.scanStatus !== 'delivered') return false;
  if (i.confirmedDeliveryScan !== undefined) return i.confirmedDeliveryScan === true;
  if (i.deliveryScanConfirmed !== undefined) return !!i.deliveryScanConfirmed;
  return i.scanStatus === 'delivered';
}

/** What the draft may say. plan=true means evaluate()/v2, whose date fields have fixed meanings. */
export function deliveryEvidence(entity, i, plan = false) {
  const exact = isIsoDate(i.deliveredDate) && i.dateSource !== 'approx' && i.dateSource !== 'guess';
  const anchor = entity ? entity.claim_window_anchor : null;
  let meaning = null;
  if (exact) {
    if (i.dateSource === 'page') meaning = 'delivered';
    else if (i.dateMeaning === 'delivered' || i.dateMeaning === 'scheduled') meaning = i.dateMeaning;
    else if (i.dateMeaning === undefined && plan) {
      // v2 Amazon asks when tracking said delivered. USPS and FedEx use this field only for a delivered date.
      if (anchor === 'delivered' || (anchor === 'shipped' && scanWasConfirmed(i))) meaning = 'delivered';
      else if (anchor === 'scheduled_delivery') meaning = 'scheduled';
    }
  }
  const blocked = !!(i.scanStatus && i.scanStatus !== 'delivered');
  if (blocked) meaning = meaning === 'delivered' ? null : meaning;
  const deliveredDate = meaning === 'delivered' ? i.deliveredDate : null;
  const scheduledDate = meaning === 'scheduled' ? i.deliveredDate : null;
  return {
    delivered: !blocked && (scanWasConfirmed(i) || !!deliveredDate),
    deliveredDate,
    scheduledDate,
    signature: !!i.signature,
  };
}

// Delivery sentences in the carrier, Amazon and Etsy signature templates.
const SENTENCE = {
  usps: ['USPS Tracking shows it as delivered on [delivered_date] to [address]', 'usps'],
  ups: ['Tracking shows a scheduled or completed delivery on [delivered_date] to [address]'],
  fedex: ['Tracking shows it as delivered on [delivered_date] to [address]'],
};

/** Template with only the claims the input supports. Returns a copy when it changes anything. */
export function supportedTemplate(entity, t, i, f, plan = false, asOf) {
  if (!t || !entity || entity.id === 'ebay') return { t, f };
  if (entity.id === 'etsy') {
    if (t.id !== 'etsy-signature' || ['not_as_described', 'late_arrival'].includes(i.problem)) return { t, f };
  } else if (!['usps', 'ups', 'fedex', 'amazon'].includes(entity.id)) return { t, f };

  const ev = deliveryEvidence(entity, i, plan);
  let subject = t.subject, body = t.body;
  const sig = t.when === 'signature' && ev.signature;
  const sched = ev.scheduledDate
    ? 'The scheduled delivery date ' + (asOf && ev.scheduledDate > asOf ? 'is ' : 'was ') + fmtDate(ev.scheduledDate) + '.'
    : '';

  if (entity.id === 'etsy') {
    if (ev.delivered && ev.signature) return { t, f };
    const replacement = ev.delivered ? 'Tracking shows the item as delivered.'
      : ev.signature ? 'A signature is recorded.' : '';
    body = body.replace(' Tracking shows the item as delivered, and a signature is recorded.', replacement ? ' ' + replacement : '');
    if (!ev.signature) subject = subject.replace(' (signature recorded)', '');
    return { t: { ...t, subject, body }, f };
  }

  let original;
  if (entity.id === 'amazon') {
    original = ', which shows as delivered on [delivered_date] to [address]' + (t.when === 'signature' ? ', with a signature recorded' : '') + '.';
  } else {
    const base = entity.id === 'ups'
      ? (t.when === 'signature' ? 'Tracking shows a delivery on [delivered_date] to [address]' : SENTENCE.ups[0])
      : SENTENCE[entity.id][0];
    const suffix = t.when !== 'signature' ? '' : entity.id === 'ups' ? ', and a signature or release is recorded' : ', and a signature is recorded';
    original = base + suffix + '.';
  }
  const start = body.indexOf(original);
  if (start < 0) return { t, f };
  const end = start + original.length;

  const signatureSentence = sig ? (entity.id === 'ups' ? 'A signature or release is recorded.' : 'A signature is recorded.') : '';
  if (t.when === 'signature' && !sig) subject = subject.replace(/ \(signature(?: or release)? recorded\)/, '');

  // Fully supported existing draft: keep its wording.
  if (ev.delivered && (t.when !== 'signature' || sig)) {
    if (ev.deliveredDate && entity.id !== 'ups') return { t, f };
    if (ev.deliveredDate && entity.id === 'ups' && t.when === 'signature') return { t, f };
    // v2 carrier drafts leave a blank for the user to add the delivered date.
    if (plan && !isIsoDate(i.deliveredDate) && entity.id !== 'ups') return { t, f };
    if (plan && !isIsoDate(i.deliveredDate) && entity.id === 'ups' && t.when === 'signature') return { t, f };
  }

  let replacement;
  if (ev.delivered) {
    const on = ev.deliveredDate ? ' on ' + fmtDate(ev.deliveredDate) : '';
    if (entity.id === 'amazon') {
      replacement = ', which shows as delivered' + on + ' to [address]' + (sig ? ', with a signature recorded' : '') + '.' + (sched ? ' ' + sched : '');
    } else {
      const lead = entity.id === 'usps' ? 'USPS Tracking' : 'Tracking';
      replacement = (sched ? sched + ' ' : '') + lead + ' shows it as delivered' + on + ' to [address]'
        + (sig ? (entity.id === 'ups' ? ', and a signature or release is recorded' : ', and a signature is recorded') : '') + '.';
    }
  } else if (entity.id === 'amazon') {
    replacement = '.' + (sched ? ' ' + sched : '') + (signatureSentence ? ' ' + signatureSentence : '');
    subject = 'Missing package, order [order]';
  } else {
    replacement = [sched, signatureSentence].filter(Boolean).join(' ');
  }

  let before = body.slice(0, start), after = body.slice(end);
  if (!replacement && before.endsWith(' ') && after.startsWith(' ')) after = after.slice(1);
  body = before + replacement + after;
  return { t: { ...t, subject, body }, f };
}

// Optional question for the main page. It changes only the carrier's message draft.
export const DELIVERY_REPLIES = ['yes', 'no', 'unsure'];
const QUESTION_CARRIERS = ['usps', 'ups', 'fedex'];

export function canAskDelivery(entity, i) {
  if (!entity || !QUESTION_CARRIERS.includes(entity.id)) return false;
  if (i.entityId !== entity.id || i.carrierId !== entity.id || i.sellerId || i.order) return false;
  if (i.problem !== 'missing' || i.trackingOnly !== true) return false;
  if (i.scanStatus && i.scanStatus !== 'delivered') return false;
  return !deliveryEvidence(entity, i).delivered;
}

/** An answer belongs to one input, carrier, store and problem. */
export function deliveryContext({ raw = '', det = null, carrierId = null, sellerId = null, problem = 'missing' } = {}) {
  const d = det || {};
  return JSON.stringify([
    d.fromShare && !raw ? 'shared' : String(raw).trim(),
    d.value || '', d.kind || '', !!d.page, d.scanStatus || null,
    carrierId || null, sellerId || null, problem || 'missing',
  ]);
}

export function saveDeliveryReply(context, reply) {
  return DELIVERY_REPLIES.includes(reply) ? { context, reply } : null;
}

export function currentDeliveryReply(saved, context) {
  return saved && saved.context === context ? saved : null;
}
