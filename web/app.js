// Claim kit v3.2: two screens, paste first. Everything runs on this device; nothing is sent.
// Red-team fixes 2026-11-23 + copy-v3.md + copy-v3.1-review + Napoleon UX.
import { detect, NAMES, CARRIERS, mask } from '../src/detect.js';
import { answer, answerKey, dateSensitive, dateUnlocksExact, route, dateLabel, DATE_PRESETS } from '../src/answer.js';
import { buildIcs } from '../src/ics.js';
import { isIsoDate } from '../src/dates.js';
import { shortDate } from '../src/plan.js';
import { addDays } from '../src/dates.js';
import { canAskDelivery, deliveryContext, saveDeliveryReply, currentDeliveryReply } from '../src/delivery-draft.js';
import { buildReport, encodeShare, decodeShare, shareUrl, issueUrl, PUBLIC_PAGE } from '../src/report.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const qs = new URLSearchParams(location.search);
const pad = n => String(n).padStart(2, '0');
const now = new Date();
let asOf = isIsoDate(qs.get('asof')) ? qs.get('asof') : `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const table = await (await fetch('data/entities.json')).json();
const rows = [...table.entities, ...(table.contact_rows || [])];
const SELLERS = ['amazon', 'ebay', 'etsy', 'walmart', 'store'];
const EX = {
  ups: '1Z999AA10123456784',
  amazon: '112-1234567-1234567',
  page: 'USPS Tracking\n9400 1118 9922 3344 5566 77\nDelivered, In/At Mailbox\nYour item was delivered in or at the mailbox on November 21, 2026 in ANYTOWN, WA 98000.\nAccepted at USPS Origin Facility\nNovember 14, 2026',
};
const st = { det: null, pick: null, carrierId: null, sellerId: null, problem: 'missing', deliveredDate: null, dateSource: 'guess',
  expectedDeliveryDate: null, expectedDateSource: 'guess', shippedDate: null,
  s1DateKey: null, fDelivered: null, fShipped: null, lastKey: null, urls: [], shared: false, deliveryReply: null };
const replyContext = () => deliveryContext({ raw: $('paste').value, det: st.det, carrierId: st.carrierId, sellerId: st.sellerId, problem: st.problem });
function discardStaleReply() { st.deliveryReply = currentDeliveryReply(st.deliveryReply, replyContext()); }
const live = t => { $('live').textContent = ''; setTimeout(() => { $('live').textContent = t; }, 30); };
const isoFromKey = key => key === 'today' ? addDays(asOf, 0) : key === 'yesterday' ? addDays(asOf, -1) : key === 'approx' ? addDays(asOf, -3) : null;

// ---------- screen 1: chip + what we read ----------
function chips(question, items) {
  $('choose').hidden = false; $('choose-q').textContent = question;
  $('choose-chips').replaceChildren(...items.map(([text, onPick]) => {
    const b = el('button', { type: 'button', className: 'pick', textContent: text }); b.addEventListener('click', onPick); return b;
  }));
}
function chip() {
  const out = $('chip-out'), d = st.det;
  $('choose').hidden = true; out.className = '';
  if (!d || (!d.candidates.length && !d.page && d.kind !== 'unknown' && !d.numbers)) { out.textContent = ''; return; }
  if (d.numbers) {
    out.textContent = 'More than one number in that text'; out.className = 'chip warn';
    chips('Which one is yours?', d.numbers.map(n => [n.label, () => { st.deliveryReply = null; st.det = detect($('paste').value, { asOf, pick: n.value }); st.pick = null; chip(); fields(); $('go').focus(); }]));
    return;
  }
  if (!d.candidates.length) { out.textContent = d.page ? 'No tracking or order number in that text' : 'This doesn’t look like a tracking or order number'; out.className = 'chip warn'; return; }
  if (d.sure) {
    const c = d.candidates[0];
    out.textContent = c.type === 'page' ? `Mentions ${c.label} · not verified` : `Matches ${c.label}${c.type === 'order' ? ' order' : ''} format · not verified`;
    out.className = 'chip ok' + (reduce ? '' : ' snap');
    return;
  }
  out.textContent = d.storeUnknown ? 'Order number · store unknown' : 'More than one match'; out.className = 'chip warn';
  chips(d.storeUnknown ? 'Which store?' : d.question || 'Which one?', d.candidates.map(c => [c.label + (c.type === 'order' && c.id !== 'store' && !/order/.test(c.label) && !d.storeUnknown ? ' order' : ''), () => { st.pick = c; go(); }]));
}
/** Under the paste: the fields we read, as editable values. Several dates → a choice, never the first. */
function fields() {
  const d = st.det, ul = $('fields'); const items = [];
  st.fDelivered = d && d.deliveredDate || null; st.fShipped = d && d.shippedDate || null;
  if (d && d.value && d.candidates.length) items.push(el('li', {}, `${d.kind === 'order' ? 'Order' : 'Tracking'} `, el('strong', { textContent: mask(d.value) })));
  const dateField = (label, key, one, many) => {
    if (!one && !many) return;
    const id = 'f-' + key;
    const ctl = many ? el('select', { id }, el('option', { value: '', textContent: 'Pick one' }), ...many.map(v => el('option', { value: v, textContent: shortDate(v) })))
      : el('input', { type: 'date', id, value: one });
    ctl.addEventListener('change', () => { st[key === 'delivered' ? 'fDelivered' : 'fShipped'] = isIsoDate(ctl.value) ? ctl.value : null; });
    items.push(el('li', {}, el('label', { htmlFor: id, textContent: label }), ctl));
  };
  if (d && d.page) { dateField('Marked delivered', 'delivered', d.deliveredDate, d.deliveredDates); dateField('Mailed', 'shipped', d.shippedDate, d.shippedDates); }
  if (d && d.signature) items.push(el('li', { textContent: 'Signature recorded' }));
  if (d && d.intl) items.push(el('li', { textContent: 'International postal format. Rules depend on the sending country.' }));
  ul.replaceChildren(...items); ul.hidden = !items.length;
  $('when-wrap').hidden = !!(d && d.page && (d.deliveredDate || d.deliveredDates));
}
function read() {
  // A delayed paste event may read the same text again; clear only when the input changed.
  if (st.savedPaste !== $('paste').value) st.deliveryReply = null;
  st.savedPaste = $('paste').value;
  st.det = detect($('paste').value, { asOf }); st.pick = null; chip(); fields();
}
$('paste').addEventListener('input', read);
$('paste').addEventListener('input', () => $('paste').removeAttribute('aria-invalid'));
// Red-team item 1: no auto-advance. Paste shows the chip; "Get my answer" advances.
$('paste').addEventListener('paste', () => setTimeout(read, 0));
$('paste').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('f1').requestSubmit(); } });
$('f1').addEventListener('submit', e => {
  e.preventDefault(); if (!st.det) read();
  const d = st.det;
  if (d && d.sure) go();
  else if (d && (d.candidates.length || d.numbers)) $('choose-chips').firstChild.focus();
  else { $('chip-out').textContent = 'Paste a tracking or order number first'; $('chip-out').className = 'chip warn'; $('paste').setAttribute('aria-invalid', 'true'); $('paste').focus(); }
});
document.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => { $('paste').value = EX[b.dataset.ex]; read(); $('go').focus(); }));

function setS1Date(key, iso) {
  // Tapping a selected chip again clears the date (nothing is prefilled or assumed).
  if (key !== 'pick' && st.s1DateKey === key) {
    document.querySelectorAll('.date-pick').forEach(b => b.setAttribute('aria-pressed', 'false'));
    st.s1DateKey = null; st.deliveredDate = null; st.dateSource = 'guess';
    $('when').hidden = true; $('when').value = '';
    return;
  }
  document.querySelectorAll('.date-pick').forEach(b => b.setAttribute('aria-pressed', b.dataset.date === key ? 'true' : 'false'));
  st.s1DateKey = key;
  if (key === 'pick') {
    $('when').hidden = false;
    if (isIsoDate(iso)) $('when').value = iso;
    $('when').focus();
    return;
  }
  $('when').hidden = true;
  $('when').value = '';
  if (key === 'approx') { st.deliveredDate = isoFromKey('approx'); st.dateSource = 'approx'; }
  else if (key === 'today' || key === 'yesterday') { st.deliveredDate = isoFromKey(key); st.dateSource = 'given'; }
  else if (isIsoDate(iso)) { st.deliveredDate = iso; st.dateSource = 'given'; }
  else { st.deliveredDate = null; st.dateSource = 'guess'; st.s1DateKey = null; }
}
document.querySelectorAll('.date-pick').forEach(b => b.addEventListener('click', () => setS1Date(b.dataset.date)));
$('when').addEventListener('change', () => {
  if (isIsoDate($('when').value)) { st.deliveredDate = $('when').value; st.dateSource = 'given'; st.s1DateKey = 'pick'; document.querySelectorAll('.date-pick').forEach(b => b.setAttribute('aria-pressed', b.dataset.date === 'pick' ? 'true' : 'false')); }
});

function apply(c) {
  if (!c) return;
  if (c.type === 'tracking') { st.carrierId = CARRIERS.includes(c.id) ? c.id : null; st.sellerId = CARRIERS.includes(c.id) ? null : c.id; }
  else if (c.type === 'page') { st.carrierId = CARRIERS.includes(c.id) ? c.id : null; st.sellerId = CARRIERS.includes(c.id) ? null : c.id; }
  else { st.carrierId = null; st.sellerId = c.id; } // order, or "Something else" → the seller
}
function go() {
  const d = st.det; if (!d) return;
  apply(st.pick || (d.sure ? d.candidates[0] : null));
  st.problem = document.querySelector('input[name=prob]:checked').value;
  // Screen 1 chip is a user-set date. Do not prefill an assumed date if they set nothing.
  if (!$('when-wrap').hidden && st.s1DateKey === 'pick' && isIsoDate($('when').value)) { st.deliveredDate = $('when').value; st.dateSource = 'given'; }
  else if (!$('when-wrap').hidden && st.s1DateKey === 'approx') { st.deliveredDate = isoFromKey('approx'); st.dateSource = 'approx'; }
  else if (!$('when-wrap').hidden && (st.s1DateKey === 'today' || st.s1DateKey === 'yesterday')) { st.deliveredDate = isoFromKey(st.s1DateKey); st.dateSource = 'given'; }
  else if (st.fDelivered) { st.deliveredDate = st.fDelivered; st.dateSource = 'page'; }
  else { st.deliveredDate = null; st.dateSource = 'guess'; }
  st.shippedDate = st.fShipped; st.lastKey = null; st.shared = false;
  // The first screen asks only for a generic date. A date read from a delivered page has dateSource 'page'.
  st.dateMeaning = 'unknown';
  discardStaleReply();
  show(2);
}

// ---------- screen 2: the answer ----------
function input() {
  const d = st.det || {};
  const isOrder = (st.pick ? st.pick.type === 'order' : d.kind === 'order');
  const i = { entityId: route({ carrierId: st.carrierId, sellerId: st.sellerId }), carrierId: st.carrierId, sellerId: st.sellerId, problem: st.problem,
    deliveredDate: st.deliveredDate, dateSource: st.dateSource, expectedDeliveryDate: st.expectedDeliveryDate, expectedDateSource: st.expectedDateSource, shippedDate: st.shippedDate,
    tracking: !isOrder ? d.value || undefined : undefined, order: isOrder ? d.value || undefined : undefined, signature: !!d.signature, scanStatus: d.scanStatus || 'delivered' };
  // Unknown tracking defaults to delivered here. Etsy and eBay drafts mention a delivered scan only when one was read.
  if (i.entityId === 'etsy') i.deliveryScanConfirmed = d.scanStatus === 'delivered' && (!st.shared || st.dateSource === 'page');
  if (i.entityId === 'ebay') i.deliveryScanConfirmed = d.scanStatus === 'delivered' && (!d.fromShare || st.dateSource === 'page');
  // Shared links keep confirmed scans only in the explicit evidence field; older links don't say.
  i.confirmedDeliveryScan = d.scanStatus === 'delivered' && (d.fromShare ? !!((d.deliveryEvidence || 0) & 1) : true);
  i.dateMeaning = st.dateMeaning || 'unknown';
  const trackingOnly = d.fromShare ? !!d.trackingOnly : !d.page && d.kind === 'tracking' && !!d.value && !isOrder;
  if (trackingOnly) {
    i.trackingOnly = true;
    discardStaleReply();
    const e = rows.find(x => x.id === i.entityId);
    if (!canAskDelivery(e, i)) {
      // A different store or problem must not bring back an earlier answer later.
      st.deliveryReply = null;
    } else if (st.deliveryReply) i.deliveryReply = st.deliveryReply.reply;
  } else st.deliveryReply = null;
  return i;
}
function fillDateSelect(sel, { current, source, guessLabel, includeApprox = true }) {
  const opts = [];
  if (source === 'guess' || !current) opts.push(['', guessLabel]);
  opts.push(['today', 'today'], ['yesterday', 'yesterday']);
  if (includeApprox) opts.push(['approx', '2–3 days ago']);
  const presetIso = { today: addDays(asOf, 0), yesterday: addDays(asOf, -1), approx: addDays(asOf, -3) };
  const matchesNamed = source === 'given' && (current === presetIso.today || current === presetIso.yesterday);
  if (current && (source === 'given' || source === 'page') && !matchesNamed) opts.push([current, shortDate(current, false)]);
  opts.push(['pick', 'pick a date…']);
  const seen = new Set();
  sel.replaceChildren(...opts.filter(([v]) => { if (seen.has(v)) return false; seen.add(v); return true; }).map(([v, t]) => el('option', { value: v, textContent: t })));
  if (source === 'guess' || !current) sel.value = '';
  else if (source === 'approx') sel.value = 'approx';
  else if (current === presetIso.today && source === 'given') sel.value = 'today';
  else if (current === presetIso.yesterday && source === 'given') sel.value = 'yesterday';
  else sel.value = [...sel.options].some(o => o.value === current) ? current : '';
}
function applyDateKey(key, iso, which) {
  const set = which === 'expected'
    ? (date, source) => { st.expectedDeliveryDate = date; st.expectedDateSource = source; }
    : (date, source) => { st.deliveredDate = date; st.dateSource = source; };
  if (key === 'pick') {
    const input = $(which === 'expected' ? 'expected-date' : 'said-date');
    input.hidden = false; input.value = (which === 'expected' ? st.expectedDeliveryDate : st.deliveredDate) || ''; input.focus();
    return false;
  }
  if (key === 'approx') { set(isoFromKey('approx'), 'approx'); return true; }
  if (key === 'today' || key === 'yesterday') { set(isoFromKey(key), 'given'); return true; }
  if (isIsoDate(key)) { set(key, 'given'); return true; }
  return false;
}
function reminder(r, a) {
  const txt = buildIcs({ date: r.date, title: r.title, url: r.url, uid: `claimkit-${r.kind}-${r.date.replace(/-/g, '')}@local`,
    alarm: r.kind === 'contact' ? 'PT9H' : '-P2D', description: r.description || 'Made by Claim kit on this device.' });
  const url = URL.createObjectURL(new Blob([txt], { type: 'text/calendar' })); st.urls.push(url);
  const link = $(r.kind === 'contact' ? 'ics-contact' : 'ics-deadline');
  link.href = url; link.hidden = false; link.textContent = r.label ? r.label : r.kind === 'contact' ? `Remind me to contact ${a.name}` : 'Remind me before the deadline';
  return txt;
}
// Grow the draft to its full height on desktop so it is not clipped mid-sentence.
// On a narrow phone, keep the current height so Copy stays above the fold; a fade shows it can be scrolled.
function fitMessage() {
  const m = $('msg');
  if (!m || $('msg-box').hidden) { if (m) { m.style.height = ''; m.classList.remove('has-more'); m.removeAttribute('aria-description'); } return; }
  m.style.height = '';
  const narrow = matchMedia('(max-width: 480px)').matches;
  if (narrow) {
    const more = m.scrollHeight > m.clientHeight + 4;
    m.classList.toggle('has-more', more);
    if (more) m.setAttribute('aria-description', 'Scroll to read the rest of the message.');
    else m.removeAttribute('aria-description');
    return;
  }
  m.classList.remove('has-more');
  m.removeAttribute('aria-description');
  m.style.height = m.scrollHeight + 'px';
}

function render(announce, dateChanged) {
  if (announce && /^Updated/.test(announce) && st.shared) st.shared = false;
  const i = input(), a = answer(i, table, asOf);
  const num = i.tracking || i.order;
  $('who-kicker').textContent = `${a.carrier ? 'Carried by ' + a.carrier : 'Carrier not known'}${num ? ` · ${i.order ? 'Order' : 'Tracking'} ${mask(num)}` : ''}`;
  $('h1-2').textContent = a.h1; $('why').textContent = a.why || '';
  const dl = a.dateLine; $('date-text').textContent = dl ? dl.text : ''; $('date-text').dataset.state = dl ? dl.state : '';
  // GUARD: a deadline built on the delivered date always sits next to the editable date, labeled by what the date means.
  const showSaid = !['not_yet', 'invalid', 'needs_shipped', 'closed'].includes(a.kind) && !(dl && dl.usesDelivered === false) || a.kind === 'closed' && dl && dl.usesDelivered;
  const guess = !a.dateKnown && st.dateSource !== 'approx';
  $('said-wrap').hidden = !showSaid;
  fillDateSelect($('said'), { current: st.deliveredDate, source: st.dateSource, guessLabel: 'Set the date' });
  $('said-wrap').classList.toggle('guess', guess);
  $('said-label').textContent = `${a.dateLabel}: `;
  const amazon = i.entityId === 'amazon' && i.problem !== 'damaged';
  $('expected-wrap').hidden = !amazon;
  if (amazon) fillDateSelect($('expected'), { current: st.expectedDeliveryDate, source: st.expectedDateSource, guessLabel: 'Set the date', includeApprox: false });
  $('shipped-wrap').hidden = !(a.kind === 'needs_shipped' || (dl && dl.needsShipped) || (st.shippedDate && ['usps', 'fedex'].includes(i.entityId)));
  if (st.shippedDate) $('shipped').value = st.shippedDate;
  const key = answerKey(a);
  const flag = $('flag');
  if (dateChanged && st.lastKey && key !== st.lastKey) { flag.hidden = false; flag.textContent = 'The date changed the answer. Check the top line.'; flag.className = 'flag' + (reduce ? '' : ' pulse'); }
  else if (amazon && a.dateKnown && !st.expectedDeliveryDate && a.kind !== 'closed') { flag.hidden = false; flag.textContent = 'This depends on the expected delivery date. Set it to see the exact deadline.'; flag.className = 'flag'; }
  else if ((guess || st.dateSource === 'guess') && showSaid && (dateSensitive(i, table, asOf) || dateUnlocksExact(i, table, asOf))) { flag.hidden = false; flag.textContent = 'This depends on that date. Set it to see the exact deadline.'; flag.className = 'flag'; }
  else flag.hidden = true;
  st.lastKey = key;
  $('tip').hidden = !a.tip; $('tip').textContent = a.tip || '';
  const report = buildReport(i, table, asOf);
  $('next').textContent = report.next;
  $('next').hidden = !report.nextDistinct;
  $('next-h').hidden = !report.nextDistinct;
  const list = $('deadlines');
  list.replaceChildren(...report.deadlines.map(d => {
    const li = el('li', {}); li.dataset.state = d.state || '';
    li.append(el('span', { className: 'when', textContent: d.label }), el('span', { className: 'what', textContent: d.text }));
    return li;
  }));
  list.hidden = !report.deadlines.length;
  list.setAttribute('data-empty', report.deadlines.length ? 'false' : 'true');
  $('dead-h').hidden = !report.deadlines.length;
  $('shared-note').hidden = !st.shared;
  const paste = $('paste').value || '';
  $('example-note').hidden = !Object.values(EX).some(v => paste === v);
  const code = encodeShare(report.share);
  const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  const href = local
    ? `${location.origin}${location.pathname}${location.search}#r=${code}`
    : shareUrl(code, PUBLIC_PAGE);
  window.__report = report; window.__share = href;
  history.replaceState(null, '', `${location.pathname}${location.search}#r=${code}`);
  $('looks-off').href = issueUrl(report, local ? href : shareUrl(code, PUBLIC_PAGE));
  $('share').classList.remove('done'); $('share').textContent = 'Copy report link';
  // message
  const m = a.message; $('msg-box').hidden = !m;
  const ask = !!m && canAskDelivery(rows.find(x => x.id === i.entityId), i);
  $('delivery-question').hidden = !ask;
  document.querySelectorAll('input[name=delivery-reply]').forEach(r => { r.checked = ask && r.value === i.deliveryReply; });
  if (m) {
    $('msg').value = `${m.subject}\n\n${m.body}`;
    $('msg-to').textContent = `Paste into: ${m.channel}` + (a.held ? ` · You can send this from ${shortDate(a.held)}` : '');
    const blanks = (m.body.match(/\[[^\]\n]+\]/g) || []).length;
    $('msg-note').textContent = blanks ? `Fill the ${blanks} blank${blanks === 1 ? '' : 's'} after you paste.` : '';
    $('official').hidden = !m.url; if (m.url) $('official').href = m.url;
  }
  fitMessage();
  $('copy-label').textContent = 'Copy message'; $('copy').classList.remove('done');
  st.urls.forEach(u => URL.revokeObjectURL(u)); st.urls = [];
  $('ics-contact').hidden = true; $('ics-deadline').hidden = true;
  window.__ics = {}; // read by the e2e test (CSP blocks fetch of blob:)
  for (const r of a.reminders) window.__ics[r.kind] = reminder(r, a);
  window.__lastIcs = window.__ics.contact || window.__ics.deadline || null;
  $('carrier').value = st.carrierId || ''; $('who').value = st.sellerId || ''; $('prob2').value = st.problem;
  const e = rows.find(x => x.id === i.entityId);
  $('look').replaceChildren(...((e && e.look_steps) || [{ title: 'Check the delivery spot, mailbox and neighbors', detail: 'Add what you checked to the message if it helps.' }]).map(s => el('li', {}, el('strong', { textContent: s.title + '.' }), ' ' + s.detail)));
  $('faq-who').textContent = a.why || '';
  $('route-note').textContent = a.routeNote || ''; $('route-note').hidden = !a.routeNote;
  $('src').textContent = a.source ? `Source: ${a.name}’s official page, checked ${a.source.lastVerified}.` : 'No official page on file for this one.';
  if (a.source) $('src').append(el('a', { href: a.source.url, target: '_blank', rel: 'noopener', textContent: ' Open it ↗' }));
  if (a.source && a.source.additionalUrl) $('src').append(el('a', { href: a.source.additionalUrl, target: '_blank', rel: 'noopener', textContent: ' Etsy’s seller help page ↗' }));
  if (announce) live(announce + a.h1);
  document.dispatchEvent(new CustomEvent('ck:render', { detail: { a, entity: e } })); // lets a page theme reword display text; no data leaves the page
  return a;
}
const opt = (v, t) => el('option', { value: v, textContent: t });
$('carrier').replaceChildren(opt('', 'Not sure'), ...CARRIERS.map(id => opt(id, NAMES[id])));
$('who').replaceChildren(opt('', 'Not from a store'), ...SELLERS.map(id => opt(id, id === 'store' ? 'Another online store' : NAMES[id])));
document.querySelectorAll('input[name=delivery-reply]').forEach(r => r.addEventListener('change', () => {
  if (!r.checked) return;
  const i = input();
  if (!canAskDelivery(rows.find(x => x.id === i.entityId), i)) return;
  st.deliveryReply = saveDeliveryReply(replyContext(), r.value);
  render('');
  live('Message updated.');
}));
$('carrier').addEventListener('change', () => { st.deliveryReply = null; st.carrierId = $('carrier').value || null; render('Updated. '); });
$('who').addEventListener('change', () => { st.sellerId = $('who').value || null; discardStaleReply(); render('Updated. '); });
$('prob2').addEventListener('change', () => { st.problem = $('prob2').value; discardStaleReply(); render('Updated. '); });
$('said').addEventListener('change', () => {
  if (applyDateKey($('said').value, null, 'said')) { st.dateMeaning = enteredDateMeaning(); $('said-date').hidden = true; render('Updated. ', true); }
});
function enteredDateMeaning() {
  const e = rows.find(x => x.id === route({ carrierId: st.carrierId, sellerId: st.sellerId }));
  const label = dateLabel(e);
  if (st.dateSource !== 'given') return 'unknown';
  return label === 'Marked delivered' ? 'delivered' : label === 'Scheduled delivery' ? 'scheduled' : 'unknown';
}
$('said-date').addEventListener('change', () => { if (isIsoDate($('said-date').value)) { st.deliveredDate = $('said-date').value; st.dateSource = 'given'; st.dateMeaning = enteredDateMeaning(); $('said-date').hidden = true; render('Updated. ', true); } });
$('expected').addEventListener('change', () => {
  if (applyDateKey($('expected').value, null, 'expected')) { $('expected-date').hidden = true; render('Updated. ', true); }
});
$('expected-date').addEventListener('change', () => { if (isIsoDate($('expected-date').value)) { st.expectedDeliveryDate = $('expected-date').value; st.expectedDateSource = 'given'; $('expected-date').hidden = true; render('Updated. ', true); } });
$('shipped').addEventListener('change', () => { if (isIsoDate($('shipped').value)) { st.shippedDate = $('shipped').value; render('Updated. ', true); } });
// Red-team item 6: "Copied" only when the clipboard write succeeded; otherwise select the text.
$('copy').addEventListener('click', async () => {
  const t = $('msg').value; let ok = false;
  try { await navigator.clipboard.writeText(t); ok = true; } catch { ok = false; }
  if (!ok) { $('msg').focus(); $('msg').select(); }
  $('copy-label').textContent = ok ? 'Copied' : 'Text selected';
  $('copy').classList.toggle('done', ok); live(ok ? 'Copied. Nothing was sent.' : 'Copy failed. The text is selected.');
});
$('back').addEventListener('click', () => show(1));
$('another').addEventListener('click', () => { st.deliveryReply = null; location.assign(location.pathname); });
$('share').addEventListener('click', async () => {
  const href = window.__share || location.href;
  let ok = false;
  try { await navigator.clipboard.writeText(href); ok = true; } catch { ok = false; }
  $('share').textContent = ok ? 'Link copied' : 'Copy failed — use the address bar';
  $('share').classList.toggle('done', ok);
  live(ok ? 'Report link copied. It holds dates and the carrier or store only.' : 'Copy failed. The link is in the address bar.');
});
$('print').addEventListener('click', () => { window.print(); live('Print dialog opened. Choose Save as PDF if you want a file.'); });

function applyShare(p) {
  st.deliveryReply = null;
  st.carrierId = p.carrierId; st.sellerId = p.sellerId;
  if (!st.carrierId && !st.sellerId && p.entityId) {
    if (CARRIERS.includes(p.entityId)) st.carrierId = p.entityId;
    else st.sellerId = p.entityId;
  }
  st.problem = p.problem; st.dateSource = p.dateSource; st.expectedDateSource = p.expectedDateSource;
  st.deliveredDate = p.deliveredDate; st.shippedDate = p.shippedDate; st.expectedDeliveryDate = p.expectedDeliveryDate;
  st.shared = true; st.det = { kind: 'none', candidates: [], sure: false, value: '', signature: p.signature, scanStatus: p.scanStatus, fromShare: true, deliveryEvidence: p.deliveryEvidence || 0 };
  if (p.deliveryReply) {
    st.det.trackingOnly = true;
    st.deliveryReply = saveDeliveryReply(replyContext(), p.deliveryReply);
  }
  st.dateMeaning = (p.deliveryEvidence || 0) & 2 ? 'delivered' : (p.deliveryEvidence || 0) & 4 ? 'scheduled' : 'unknown';
  if (p.asOf && isIsoDate(p.asOf)) asOf = p.asOf;
}

// Live step trail: runs once while the answer is built. Instant under reduced motion
// or when opening a shared report. ?trail=mid holds on the second step for screenshots.
let trailTimer = 0;
const trailHold = qs.get('trail');
function clearTrail() { if (trailTimer) { clearTimeout(trailTimer); trailTimer = 0; } }
function markTrail(state, current) {
  const trail = $('trail'); if (!trail) return;
  trail.hidden = false;
  document.body.dataset.trail = state;
  [...trail.querySelectorAll('li')].forEach((li, idx) => {
    const s = state === 'done' || idx < current ? 'done' : idx === current ? 'now' : '';
    li.dataset.state = s;
    if (s === 'now') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
}
function revealAnswer() {
  document.body.dataset.trail = 'done';
  markTrail('done', 99);
  fitMessage();
  scrollTo(0, 0);
  live((st.shared ? 'A shared deadline report: ' : 'Your answer: ') + $('h1-2').textContent);
  $('h1-2').focus();
}
function playTrail(done) {
  const items = [...$('trail').querySelectorAll('li')];
  let i = 0;
  const tick = () => {
    if (trailHold === 'mid' && i === 1) { markTrail('run', i); live(items[i].textContent); return; }
    if (i >= items.length) { done(); return; }
    markTrail('run', i);
    live(items[i].textContent);
    i += 1;
    trailTimer = setTimeout(tick, 320);
  };
  tick();
}
function show(n) {
  clearTrail();
  $('s1').hidden = n !== 1; $('s2').hidden = n !== 2;
  document.body.dataset.screen = n;
  if (n === 2) {
    $('said-date').hidden = true; $('expected-date').hidden = true;
    $('trail').hidden = false;
    render('');
    const instant = reduce || st.shared || trailHold === '0' || document.body.dataset.instant === '1';
    if (instant) revealAnswer();
    else playTrail(revealAnswer);
  } else {
    document.body.dataset.trail = '';
    if (st.shared) { st.shared = false; history.replaceState(null, '', location.pathname + location.search); }
    else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    $('h1-1').focus(); live('Back to the paste box. Your input is kept.');
  }
}

const hash = /^#r=(.+)$/.exec(location.hash);
if (hash) {
  const p = decodeShare(decodeURIComponent(hash[1]));
  if (p) { applyShare(p); show(2); }
  else { live('That shared link is damaged or from a newer version. Paste a tracking or order number to start again.'); history.replaceState(null, '', location.pathname + location.search); }
}
// README replay link: ?demo=ups|amazon|page fills a made-up example and runs the trail.
// Optional date=today|yesterday|approx (default yesterday). Example buttons still do not auto-advance.
const demoKey = qs.get('demo');
if (!hash && demoKey && Object.hasOwn(EX, demoKey)) {
  $('paste').value = EX[demoKey];
  read();
  const dateKey = qs.get('date');
  const demoDate = (dateKey === 'today' || dateKey === 'yesterday' || dateKey === 'approx') ? dateKey : 'yesterday';
  setS1Date(demoDate);
  if (st.det && st.det.sure) setTimeout(() => go(), 700);
}
addEventListener('resize', () => { if (document.body.dataset.screen === '2') fitMessage(); });
document.body.dataset.ready = '1'; document.body.dataset.screen = document.body.dataset.screen || 1;
