// Pure evaluation: a user input + the entity table → the next step, a deadline, and whether a template may be shown.
// No I/O, no network, no model. Etsy seller messages are available before a case opens; other templates follow the published wait and the "have you looked" gate.
import { isIsoDate, addDays, addMonths, addWaitHours, addBusinessDays, fmtDate } from './dates.js';
import { supportedTemplate } from './delivery-draft.js';

const DATE_FIELDS = {
  shippedDate: 'mailing or ship date',
  deliveredDate: 'delivered or scheduled-delivery date',
  scheduledDate: 'scheduled delivery date',
  estimatedDeliveryDate: 'estimated delivery date',
  contactedSellerOn: 'date you contacted the seller',
};

function fail(outcome, headline, extra = {}) {
  return { outcome, headline, offerTemplate: false, waitUntil: null, deadline: null, deadlinePassed: false, steps: [], template: null, warnings: [], ...extra };
}

function dateFor(anchor, input) {
  switch (anchor) {
    case 'shipped': return input.shippedDate || null;
    case 'delivered': return input.deliveredDate || null;
    case 'scheduled_delivery': return input.scheduledDate || input.deliveredDate || null;
    case 'estimated_delivery': return input.estimatedDeliveryDate || input.deliveredDate || null;
    case 'seller_contact': return input.contactedSellerOn || null;
    case null:
    case undefined:
    case '': return null;
    default: throw new Error(`Unknown date anchor: ${anchor}`);
  }
}

function deadlineOn(entity, anchorDate) {
  if (!anchorDate) return null;
  if (entity.claim_window_months) return addMonths(anchorDate, entity.claim_window_months);
  if (entity.claim_window_days != null) return addDays(anchorDate, entity.claim_window_days);
  return null;
}

function fill(text, fields) {
  return text.replace(/\[([a-z_]+)\]/g, (_, k) => fields[k] ?? `[${k}]`);
}

/**
 * @param {object} input
 * @param {{entities: object[]}} table
 * @param {{asOf?: string}} [opts]
 */
export function evaluate(input = {}, table, opts = {}) {
  const out = evaluateRules(input, table, opts);
  if (!out.template || !out.entity) return out;
  const asOf = opts.asOf || input.asOf;
  const original = (out.entity.templates || []).find(t => t.id === out.template.id);
  if (!original) return out;
  const f = templateFields(input, asOf, out.deadline, out.waitUntil);
  const next = supportedTemplate(out.entity, original, input, f, true, asOf).t;
  if (next === original) return out;
  return { ...out, template: { ...out.template, subject: fill(next.subject, f), body: fill(next.body, f) } };
}

function evaluateRules(input = {}, table, opts = {}) {
  const asOf = opts.asOf || input.asOf;
  if (!isIsoDate(asOf)) return fail('invalid_input', 'An as-of date is required, in YYYY-MM-DD form.');
  if (!input.entityId) return fail('invalid_input', 'Choose a carrier or marketplace.');
  const entity = (table.entities || []).find(e => e.id === input.entityId);
  if (!entity) return fail('unknown_entity', 'That carrier or marketplace is not in this table.');

  for (const [k, label] of Object.entries(DATE_FIELDS)) {
    if (input[k] && !isIsoDate(input[k])) return fail('invalid_input', `The ${label} is not a valid date.`, { entity });
  }
  if (input.shippedDate && input.deliveredDate && input.deliveredDate < input.shippedDate) {
    return fail('invalid_input', 'The delivered date is before the mailing or ship date.', { entity });
  }

  const base = { entity, status: entity.status, sourceUrl: entity.source_url, lastVerified: entity.last_verified };
  // Etsy non-delivery only. Damaged and not-as-described items keep their own path.
  const etsyMissing = entity.id === 'etsy' && !!entity.non_delivery_case
    && !['damaged', 'not_as_described', 'late_arrival'].includes(input.problem);

  // An Etsy buyer can still message the seller while a package is on the way.
  if (!etsyMissing && (input.scanStatus === 'in_transit' || input.scanStatus === 'out_for_delivery')) {
    const headline = input.scanStatus === 'out_for_delivery'
      ? 'This is not a missing-package claim yet: tracking still shows the package out for delivery.'
      : 'This is not a missing-package claim yet: tracking still shows the package in transit.';
    return fail('not_a_missing_claim', headline, { ...base, steps: entity.early_steps || [] });
  }

  if (input.destType === 'pickup_point' || input.scanStatus === 'pickup_hold') {
    return fail('pickup', 'Tracking shows a pickup-point or hold delivery. Collect it, or ask the location to confirm it is still there, before treating the package as lost.', {
      ...base, steps: entity.pickup_steps || [{ title: 'Check the pickup location', detail: 'Ask the pickup point, locker, or post office whether the package is still being held, and collect it if it is.' }],
    });
  }

  if (input.found) {
    return fail('found', 'If you have the package, you do not need a missing-item claim.', { ...base });
  }

  const waitAnchor = dateFor(entity.wait_anchor, input);
  const deadlineAnchor = dateFor(entity.claim_window_anchor, input);
  const missing = [];
  if (entity.wait_anchor && entity.wait_hours != null && !waitAnchor) missing.push(DATE_FIELDS[anchorField(entity.wait_anchor)] || entity.wait_anchor);
  if (entity.claim_window_anchor && !deadlineAnchor) missing.push(DATE_FIELDS[anchorField(entity.claim_window_anchor)] || entity.claim_window_anchor);
  if (missing.length) {
    const uniq = [...new Set(missing)];
    return fail('invalid_input', `To apply ${entity.name}'s published window, this tool needs the ${uniq.join(' and the ')}.`, { ...base });
  }

  const waitUntil = etsyMissing && waitAnchor ? addDays(waitAnchor, entity.non_delivery_case.days_after_estimated_delivery)
    : entity.id === 'etsy' && entity.non_delivery_case ? waitAnchor
    : entity.wait_hours != null && waitAnchor ? addWaitHours(waitAnchor, entity.wait_hours) : waitAnchor;
  const deadline = deadlineOn(entity, deadlineAnchor);
  const deadlinePassed = !!(deadline && asOf > deadline);
  const stillWaiting = !!(waitUntil && asOf < waitUntil);

  const warnings = [];
  if (entity.status === 'needs_review') warnings.push(`This ${entity.name} row is marked needs review (${entity.open_questions.join(' ')}). Confirm on the official page before you act.`);
  if (input.signature) warnings.push(entity.signature_note || 'A signature was recorded. That is often treated as evidence of delivery, and a missing-item claim is usually harder. Say only what you know.');
  if (entity.release_exclusion_note && input.destType === 'apartment') warnings.push(entity.release_exclusion_note);

  const steps = (entity.steps || []).slice();
  const fields = templateFields(input, asOf, deadline, waitUntil);

  if (etsyMissing && !deadlinePassed) {
    const contactedOn = input.contactedSellerOn || null;
    const sellerOn = sellerReadyOn(entity, contactedOn || asOf);
    const caseOpens = sellerOn > waitUntil ? sellerOn : waitUntil;
    const common = { ...base, waitUntil, caseOpens, deadline, deadlinePassed: false, warnings, steps };
    const early = asOf <= waitAnchor;
    // Asking for a delivery update before the estimated date does not require searching for a missing package.
    if (!input.looked && !early) {
      return {
        ...common, outcome: 'look', offerTemplate: false, steps: entity.look_steps || defaultLookSteps(), template: null,
        headline: 'Before any claim, check the places a package often ends up — and tick the list to confirm you have looked.',
      };
    }
    const marked = input.deliveryScanConfirmed !== undefined ? input.deliveryScanConfirmed : input.scanStatus === 'delivered';
    if (contactedOn && asOf >= caseOpens) {
      const when = input.signature ? 'signature' : 'first_contact';
      const template = marked && !input.signature ? etsyMarkedTemplate(entity, when, fields) : pickTemplate(entity, when, fields);
      return { ...common, outcome: 'ready', offerTemplate: !!template, template, escalateOn: null,
        headline: readyHeadline(entity, deadline) };
    }
    const when = early ? 'delivery_update' : 'seller_contact';
    let template = !early && marked ? etsyMarkedTemplate(entity, when, fields) : pickTemplate(entity, when, fields);
    if (early && template) {
      template = { ...template, body: template.body.replace('\n\nThank you,', '\n\nThe estimated delivery date is ' + fmtDate(waitAnchor) + '.\n\nThank you,') };
    }
    const subject = contactedOn ? 'You' : 'If you message the seller today, you';
    const windowText = caseOpens === deadline
      ? subject + ' have one day to open a case yourself: ' + fmtDate(caseOpens) + '. Check your Etsy order ' + (asOf === caseOpens ? 'today' : 'that day') + '.'
      : subject + ' can open a case yourself from ' + fmtDate(caseOpens) + ' · Last day ' + fmtDate(deadline) + '.';
    const headline = contactedOn
      ? (caseOpens > deadline ? 'Wait until ' + fmtDate(caseOpens) + ' before opening an Etsy case.' : windowText) + ' Follow the date Etsy shows on your order.'
      : 'Message the seller on Etsy now. ' + (caseOpens > deadline ? 'Only opening a case has to wait for Etsy’s dates.' : windowText);
    return { ...common, outcome: 'contact_seller', offerTemplate: !!template, template, headline };
  }

  if (stillWaiting) {
    return {
      ...base, outcome: 'wait', offerTemplate: false, waitUntil, deadline, deadlinePassed: false, warnings, steps,
      template: null,
      headline: `Wait until ${fmtDate(waitUntil)} before starting ${entity.name}'s claim or report process.`,
    };
  }

  if (deadlinePassed) {
    return {
      ...base, outcome: 'closed', offerTemplate: false, waitUntil, deadline, deadlinePassed: true, warnings, steps,
      template: null,
      headline: `The published ${entity.name} window closed on ${fmtDate(deadline)}. This tool will not draft a message that implies a timely claim.`,
    };
  }

  if (!input.looked) {
    return {
      ...base, outcome: 'look', offerTemplate: false, waitUntil, deadline, deadlinePassed: false, warnings, steps: entity.look_steps || defaultLookSteps(),
      template: null,
      headline: 'Before any claim, check the places a package often ends up — and tick the list to confirm you have looked.',
    };
  }

  // Marketplace: some rows require a seller contact + wait before the escalation template.
  if (entity.requires_seller_contact && !sellerContactReady(entity, input, asOf)) {
    const contactedOn = input.contactedSellerOn;
    const readyOn = contactedOn ? sellerReadyOn(entity, contactedOn) : null;
    const waitLabel = entity.seller_contact_wait_business_days
      ? `${entity.seller_contact_wait_business_days} business days`
      : `${entity.seller_contact_wait_hours || 48} hours`;
    const headline = contactedOn
      ? `You can ask ${entity.name} to step in after ${fmtDate(readyOn)}, which is ${waitLabel} after you contacted the seller.`
      : `Your first step is to contact the seller through ${entity.name}, then wait ${waitLabel} before asking ${entity.name} to step in.`;
    const template = entity.id === 'ebay' ? ebayTemplate(entity, input, fields, asOf, false) : pickTemplate(entity, 'seller_contact', fields);
    return {
      ...base, outcome: 'contact_seller', offerTemplate: !!template, waitUntil: readyOn, deadline, deadlinePassed: false, warnings, steps, template, headline,
    };
  }

  const template = entity.id === 'ebay'
    ? ebayTemplate(entity, input, fields, asOf, true)
    : pickTemplate(entity, input.signature ? 'signature' : 'first_contact', fields) || pickTemplate(entity, 'first_contact', fields);
  const escalateOn = entity.escalate_after_business_days && asOf ? addBusinessDays(asOf, entity.escalate_after_business_days) : null;
  return {
    ...base,
    outcome: 'ready',
    offerTemplate: !!template,
    waitUntil, deadline, deadlinePassed: false, warnings, steps, template,
    escalateOn,
    headline: readyHeadline(entity, deadline),
  };
}

function etsyMarkedTemplate(entity, when, fields) {
  const id = when === 'seller_contact' ? 'etsy-seller-marked' : 'etsy-first-marked';
  const templates = entity.templates.filter(t => t.id === id);
  return pickTemplate({ ...entity, templates }, when, fields);
}

/** eBay: a default or unknown scan is not evidence of delivery. Same rule as Etsy. */
export function ebayMarked(input) {
  return input.deliveryScanConfirmed !== undefined ? !!input.deliveryScanConfirmed : input.scanStatus === 'delivered';
}

/** eBay drafts escalate only after recorded seller contact and the required wait. */
export function ebayTemplate(entity, input, fields, asOf, escalate) {
  const ready = !!escalate && sellerContactReady(entity, input, asOf);
  const marked = ebayMarked(input);
  const base = !ready ? 'ebay-seller' : input.signature ? 'ebay-signature' : 'ebay-first';
  const when = !ready ? 'seller_contact' : input.signature ? 'signature' : 'first_contact';
  const t = pickTemplate({ ...entity, templates: entity.templates.filter(x => x.id === base + (marked ? '-marked' : '')) }, when, fields);
  if (!t) return null;
  const date = input.estimatedDeliveryDate || input.deliveredDate;
  if (!isIsoDate(date) || ['approx', 'guess'].includes(input.dateSource)) {
    const phrase = ' The estimated delivery date was ' + fields.estimated_delivery_date;
    t.body = t.body.replace(phrase + ', and I have not received the item.', ' I have not received the item.').replace(phrase + '.', '');
  } else if (marked && input.dateSource === 'page' && input.deliveredDate === date) {
    // A date read from a delivered tracking page is the delivered date, not the estimate.
    t.body = t.body.replace(' The estimated delivery date was ' + fields.estimated_delivery_date + '.', '')
      .replace('Tracking shows the item as delivered', 'Tracking shows the item as delivered on ' + fmtDate(date));
  }
  if (!ready && input.signature) {
    t.body = t.body.replace('\n\nPlease let me know how we can resolve this.', ' A signature is recorded.\n\nPlease let me know how we can resolve this.');
  }
  return t;
}

function anchorField(anchor) {
  return {
    shipped: 'shippedDate',
    delivered: 'deliveredDate',
    scheduled_delivery: 'deliveredDate',
    estimated_delivery: 'estimatedDeliveryDate',
    seller_contact: 'contactedSellerOn',
  }[anchor];
}

function sellerReadyOn(entity, contactedOn) {
  if (entity.seller_contact_wait_business_days) return addBusinessDays(contactedOn, entity.seller_contact_wait_business_days);
  return addWaitHours(contactedOn, entity.seller_contact_wait_hours || 48);
}

function sellerContactReady(entity, input, asOf) {
  if (!input.contactedSellerOn) return false;
  return asOf >= sellerReadyOn(entity, input.contactedSellerOn);
}

function readyHeadline(entity, deadline) {
  const next = entity.next_step_headline || `Your next step is to follow ${entity.name}'s published process.`;
  return deadline ? `${next} The published window runs through ${fmtDate(deadline)}.` : next;
}

function pickTemplate(entity, when, fields) {
  const t = (entity.templates || []).find(x => x.when === when) || (when === 'signature' ? null : (entity.templates || [])[0]);
  if (!t) return null;
  return { id: t.id, when: t.when, subject: fill(t.subject, fields), body: fill(t.body, fields), officialUrl: entity.file_url || entity.source_url };
}

function templateFields(input, asOf, deadline, waitUntil) {
  return {
    name: input.name || '[your name]',
    tracking: input.tracking || '[tracking number]',
    order: input.order || '[order number]',
    address: input.address || '[delivery address]',
    shipped_date: input.shippedDate ? fmtDate(input.shippedDate) : '[mailing date]',
    delivered_date: input.deliveredDate ? fmtDate(input.deliveredDate) : '[delivered date]',
    estimated_delivery_date: input.estimatedDeliveryDate ? fmtDate(input.estimatedDeliveryDate) : (input.deliveredDate ? fmtDate(input.deliveredDate) : '[estimated delivery date]'),
    as_of: fmtDate(asOf),
    deadline: deadline ? fmtDate(deadline) : '[deadline]',
    wait_until: waitUntil ? fmtDate(waitUntil) : '[date]',
  };
}

function defaultLookSteps() {
  return [
    { title: 'Look around the delivery spot', detail: 'Porch, side door, garage, building lobby, mailroom, and any locker or hiding place you have used before.' },
    { title: 'Ask the people who might have it', detail: 'Household members, neighbors, a front desk, or building staff. Check the mailbox too.' },
    { title: 'Re-read the tracking details', detail: 'Confirm the address, whether a photo or signature was recorded, and whether it went to a pickup point.' },
  ];
}

export { dateFor, deadlineOn };
