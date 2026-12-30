// Pure: turns evaluate() output into the v2 "Your plan" screen (H1 parts + up to 3 rows).
// Builds on src/claim.js; does not change its rules or gates. No I/O, no network, no model.
import { evaluate } from './claim.js';
import { addDays } from './dates.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(s, withDow = true) {
  const d = new Date(s + 'T00:00:00Z');
  // Always include the year so a November visit does not read "Jan 21" as this year.
  const md = `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
  return withDow ? `${DOW[d.getUTCDay()]}, ${md}` : md;
}
export function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

// What each official page calls the last action. "File a claim" only where the source says claim.
const FINAL = {
  usps: { by: 'File by', text: 'Insured? File an insurance claim' },
  ups: { by: 'File by', text: 'File a UPS claim' },
  fedex: { by: 'File by', text: 'File a FedEx claim' },
  amazon: { by: 'Contact by', text: 'Contact Amazon' },
  ebay: { by: 'Report by', text: 'Report it through eBay' },
  etsy: { by: 'Open by', text: 'Open an Etsy case' },
};
const FIRST = {
  usps: 'Start a Missing Mail search on usps.com',
  ups: 'Start a claim on the UPS claims page',
  fedex: 'Report it missing on the FedEx tracking page',
  amazon: 'Contact Amazon about the missing package',
  ebay: 'Message the seller through eBay',
  etsy: 'Send the seller a Help with order message',
};
const ESCALATE = { ebay: 'Ask eBay to step in', etsy: 'Open an Etsy case' };

function rowState(asOf, opens, by) {
  if (by && asOf > by) return 'closed';
  if (opens && asOf < opens) return 'wait';
  if (by && daysBetween(asOf, by) <= 7) return 'urgent';
  return 'ready';
}

/** Plan for the user's case. Uses looked:true so the plan shows dates before the checks step. */
export function buildPlan(input, table, asOf) {
  const out = evaluate({ ...input, looked: true }, table, { asOf });
  const e = out.entity;
  if (!e || ['invalid_input', 'unknown_entity', 'not_a_missing_claim', 'pickup', 'found'].includes(out.outcome)) return { out, rows: [], kind: out.outcome };
  const name = e.name, deadline = out.deadline, verified = e.status === 'verified';
  const rows = [];
  if (e.id === 'usps' && e.missing_mail_search && input.shippedDate) {
    const opens = addDays(input.shippedDate, e.missing_mail_search.days_from_mailing);
    rows.push({ key: asOf < opens ? `Opens ${shortDate(opens, false)}` : 'Do now', text: FIRST.usps, date: opens, state: rowState(asOf, opens, deadline) });
  } else if (out.outcome === 'wait') {
    rows.push({ key: `Opens ${shortDate(out.waitUntil, false)}`, text: FIRST[e.id], date: out.waitUntil, state: 'wait' });
  } else {
    rows.push({ key: 'Do now', text: FIRST[e.id], date: asOf, state: rowState(asOf, null, deadline) });
  }
  if (e.id === 'etsy' && out.caseOpens) {
    const opens = out.caseOpens;
    if (input.contactedSellerOn) rows[rows.length - 1] = { key: shortDate(input.contactedSellerOn, false), text: 'Seller messaged through Help with order', date: input.contactedSellerOn, state: 'ready' };
    if (opens > deadline) {
      rows.push({ key: 'Check your order', text: 'The 48-hour wait after messaging the seller ends after this deadline', date: null, state: 'closed' });
    } else {
      const oneDay = opens === deadline;
      const subject = input.contactedSellerOn ? 'You' : 'If you message the seller today, you';
      let text;
      if (oneDay) {
        text = subject + ' have one day to open a case yourself: ' + shortDate(opens)
          + '. Check your Etsy order ' + (asOf === opens ? 'today' : 'that day') + '.';
      } else if (asOf >= opens) {
        text = 'You can open a case yourself now · Last day ' + shortDate(deadline);
      } else {
        text = subject + ' can open a case yourself from ' + shortDate(opens) + ' · Last day ' + shortDate(deadline);
      }
      rows.push({ key: oneDay ? 'One day only' : asOf < opens ? 'From ' + shortDate(opens, false) : 'Do now',
        text, date: opens, state: oneDay && asOf <= deadline ? 'urgent' : rowState(asOf, opens, deadline) });
    }
  } else if (e.requires_seller_contact) {
    const opens = out.outcome === 'contact_seller' ? out.waitUntil : null;
    rows.push({ key: opens ? `Opens ${shortDate(opens, false)}` : `After ${e.seller_contact_wait_business_days ? e.seller_contact_wait_business_days + ' business days' : (e.seller_contact_wait_hours || 48) + ' hours'}`, text: ESCALATE[e.id], date: opens, state: opens ? rowState(asOf, opens, deadline) : 'wait' });
  } else if (e.id === 'usps' && out.waitUntil && asOf < out.waitUntil) {
    rows.push({ key: `Opens ${shortDate(out.waitUntil, false)}`, text: 'Insurance claims open', date: out.waitUntil, state: 'wait' });
  }
  if (deadline) rows.push({ key: `${FINAL[e.id].by} ${shortDate(deadline, false)}`, text: e.id === 'etsy' && out.caseOpens && out.caseOpens <= deadline
      ? (out.caseOpens === deadline ? 'You have one day to open a case yourself: ' + shortDate(deadline, false) : 'Open an Etsy case yourself')
      : FINAL[e.id].text, date: deadline, state: rowState(asOf, null, deadline) });

  if (e.id === 'etsy' && out.outcome === 'closed' && e.non_delivery_case && input.problem !== 'damaged'
      && !['not_as_described', 'late_arrival'].includes(input.problem)) {
    for (const row of rows) {
      row.state = 'closed';
      if (row.key === 'Do now') { row.key = 'Closed'; row.date = null; }
    }
  }

  const daysLeft = deadline && verified && asOf <= deadline ? daysBetween(asOf, deadline) : null;
  let h1, sub = null, quiet = null, kind;
  if (out.outcome === 'closed') { kind = 'closed'; h1 = `${name}'s deadline passed on ${shortDate(deadline)}`; }
  else if (e.id === 'etsy' && out.caseOpens) {
    kind = 'open';
    h1 = out.outcome === 'ready' ? 'You can open an Etsy case yourself'
      : input.contactedSellerOn ? (out.caseOpens === deadline
          ? 'You have one day to open a case yourself: ' + shortDate(out.caseOpens)
          : 'You can open a case yourself from ' + shortDate(out.caseOpens))
      : 'Message the seller on Etsy now';
    if (out.caseOpens > deadline && input.contactedSellerOn) h1 = 'Check the dates Etsy shows on your order';
    sub = out.caseOpens === deadline
      ? (input.contactedSellerOn ? 'You' : 'If you message the seller today, you') + ' have one day to open a case yourself: ' + shortDate(out.caseOpens)
        + '. Check your Etsy order ' + (asOf === deadline ? 'today' : 'that day') + '. Follow the date Etsy shows on your order.'
      : 'Follow the date Etsy shows on your order.';
    quiet = 'Deadline ' + shortDate(deadline, false);
  } else if (out.outcome === 'wait') {
    kind = 'wait'; const n = daysBetween(asOf, out.waitUntil);
    h1 = e.id === 'usps' ? `You can file a USPS claim from ${shortDate(out.waitUntil)}` : `You can contact ${name} from ${shortDate(out.waitUntil)}`; sub = `${n} day${n === 1 ? '' : 's'} from now`;
    quiet = deadline ? `Deadline ${shortDate(deadline, false)}` : null;
  } else { kind = 'open'; h1 = deadline ? `Contact ${name} by ${shortDate(deadline)}` : `Contact ${name} now`; }
  return { out, kind, h1, sub, quiet, rows: rows.slice(0, 3), daysLeft, deadline, entity: e };
}

/** Can a message be shown? Blocked only by a genuinely unmet wait or a closed window. */
export function messageGate(planResult) {
  const o = planResult.out;
  if (o.outcome === 'closed') return { ok: false, reason: `The deadline has passed, so we won't write a message that suggests you're on time. You can still contact ${o.entity.name} directly.` };
  if (o.outcome === 'wait') return { ok: false, reason: `${o.entity.name} asks you to wait until ${shortDate(o.waitUntil)}. Come back then and your message will be ready.` };
  if (!o.template) return { ok: false, reason: 'No message for this case.' };
  return { ok: true };
}

export const BLANK_RE = /\[([^\]\n]+)\]/g;
export function countBlanks(text) { return (text.match(BLANK_RE) || []).length; }
