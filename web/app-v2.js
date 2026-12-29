// Claim kit v2 UI: a 6-step guided journey. Reads this site's own JSON, calls pure modules, renders.
// No network beyond this site's files, no model calls, nothing is sent anywhere.
import table from '../data/entities.json' with { type: 'json' };
import { buildPlan, messageGate, shortDate, countBlanks, BLANK_RE } from '../src/plan.js';
import { buildIcs } from '../src/ics.js';
import { fmtDate } from '../src/dates.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const byId = Object.fromEntries(table.entities.map(e => [e.id, e]));
const TOTAL = 6;

// Made-up USPS example (dates only; evaluate() and the verified USPS row decide the rest).
const SAMPLE = { entityId: 'usps', asOf: '2026-11-16', shippedDate: '2026-10-01', deliveredDate: '2026-10-20', scanStatus: 'delivered', destType: 'apartment', signature: false };

// Per-company date question (copy: docs/copy-v2.md, Step 2).
const DATEQ = {
  usps: { h1: 'When did you mail it?', label: 'Date mailed', field: 'shippedDate' },
  fedex: { h1: 'When did it ship?', label: 'Date it shipped', field: 'shippedDate' },
  ups: { h1: 'When was it due to arrive?', label: 'Date it was due', field: 'deliveredDate' },
  amazon: { h1: 'When did tracking say delivered?', label: 'Date tracking said delivered', field: 'deliveredDate' },
  ebay: { h1: 'When was it due to arrive?', label: 'Date it was due', field: 'estimatedDeliveryDate' },
  etsy: { h1: 'When was it due to arrive?', label: 'Date it was due', field: 'estimatedDeliveryDate' },
};
const PRIMARY = { 1: 'Continue', 2: 'Continue', 3: 'See my plan', 4: 'Next: quick checks', 5: 'Get my message', 6: 'Copy message' };
const PLACEHOLDER_FIELDS = [
  { key: 'name', token: '[your name]', label: 'Your name' },
  { key: 'address', token: '[delivery address]', label: 'Delivery address' },
  { key: 'tracking', token: '[tracking number]', label: 'Tracking number', ph: 'From your shipping email' },
  { key: 'order', token: '[order number]', label: 'Order number (if you have one)' },
  { key: 'shipped', token: '[mailing date]', label: 'Date it was mailed or shipped', type: 'date' },
  { key: 'delivered', token: '[delivered date]', label: 'Date tracking said delivered', type: 'date' },
  { key: 'estimated', token: '[estimated delivery date]', label: 'Date it was due', type: 'date' },
];

const S = { step: 1, demo: false, buy: null, carrier: null, scan: null, sig: null, dest: null, date: '', contacted: '', asOf: todayLocal(), checked: false, fields: {}, plan: null, softStop: null, closedContact: false };
let player = null;

function todayLocal() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const entityId = () => (S.buy === 'self' ? S.carrier : ['amazon', 'ebay', 'etsy'].includes(S.buy) ? S.buy : null);
const radio = n => (document.querySelector(`input[name=${n}]:checked`) || {}).value || null;

function input() {
  if (S.demo) return { ...SAMPLE };
  const id = entityId(), q = DATEQ[id] || {};
  const i = { entityId: id, asOf: S.asOf, scanStatus: S.scan, signature: S.sig === 'yes', destType: id === 'ups' ? (S.dest || 'house') : 'house', contactedSellerOn: S.contacted || undefined };
  if (q.field && S.date) i[q.field] = S.date;
  return i;
}
const asOf = () => (S.demo ? SAMPLE.asOf : S.asOf);

// ---------- answered? (primary disabled until true, with a visible hint) ----------
function answered(step) {
  switch (step) {
    case 1: return S.buy && S.buy !== 'unsure' && (S.buy !== 'self' || !!S.carrier) ? '' : S.buy === 'unsure' ? 'Pick where you bought it to continue' : S.buy === 'self' ? 'Pick who carried it' : 'Pick one to continue';
    case 2: if (!S.scan) return 'Pick one to continue'; if (S.scan !== 'delivered') return ''; if (!S.sig) return 'Answer the signature question'; if (entityId() === 'ups' && !S.dest) return 'Pick where it was left'; return '';
    case 3: if (!S.date) return 'Add the date to continue'; if (S.date > S.asOf && entityId() !== 'etsy') return 'That date is after today'; return '';
    case 4: return '';
    case 5: return S.checked || ['chk-place', 'chk-people', 'chk-mail'].every(id => $('#' + id).checked) ? '' : 'Tick all 3, or skip';
    case 6: return '';
  }
  return '';
}

// ---------- render ----------
function show(step, { focus = true } = {}) {
  S.step = step;
  for (const sec of $$('.step')) sec.hidden = Number(sec.dataset.step) !== step;
  $('#progress').hidden = step === 1 && !S.demo;
  $('#progress-text').textContent = `Step ${step} of ${TOTAL}`;
  $$('.dots li').forEach((li, i) => { li.className = i + 1 < step ? 'done' : i + 1 === step ? 'cur' : ''; });
  $('#back').hidden = step === 1;
  $('#example-banner').hidden = !S.demo;
  if (step === 2) paintTracking();
  if (step === 3) paintDate();
  if (step === 4) paintPlan();
  if (step === 5) paintChecks();
  if (step === 6) paintMessage();
  paintBar();
  const h = $(`#h-${step}`);
  $('#step-live').textContent = `Step ${step} of ${TOTAL}: ${h.textContent}`;
  if (focus) h.focus();
  if (location.hash !== `#step-${step}`) history.replaceState(null, '', `#step-${step}`);
}

function paintBar() {
  const p = $('#primary');
  let label = PRIMARY[S.step], hint = answered(S.step);
  if (S.step === 2 && S.softStop) { label = 'Start over'; hint = ''; }
  if (S.step === 4 && S.plan && S.plan.kind === 'closed') label = 'See who to contact anyway';
  if (S.step === 6 && !(S.plan && messageGate(S.plan).ok)) label = 'Start over';
  p.textContent = label;
  p.disabled = !!hint;
  $('#primary-hint').textContent = hint;
}

function paintTracking() {
  const delivered = S.scan === 'delivered';
  $('#sig-q').hidden = !delivered;
  $('#dest-q').hidden = !(delivered && entityId() === 'ups');
  const msg = {
    out_for_delivery: 'It’s still on the way. Come back after the expected delivery date.',
    in_transit: 'It’s still on the way. Come back after the expected delivery date.',
    pickup_hold: 'Pick it up there first. Not there? Come back and choose “Delivered, but I can’t find it.”',
  }[S.scan];
  const etsyTransit = entityId() === 'etsy' && (S.scan === 'in_transit' || S.scan === 'out_for_delivery');
  S.softStop = etsyTransit ? null : (msg || null);
  const shown = etsyTransit ? 'You can message the Etsy seller now. Continue to add your estimated delivery date.' : msg;
  $('#soft-stop').hidden = !shown;
  $('#soft-stop-text').textContent = shown || '';
}

function paintDate() {
  const id = entityId(), q = DATEQ[id], e = byId[id];
  $('#h-3').textContent = q.h1;
  $('#date-label').textContent = q.label;
  $('#date-body').textContent = `${e.name} counts your deadline from this date, so it’s the only one we need.`;
  $('#contacted-wrap').hidden = !e.requires_seller_contact;
  $('#date-main').value = S.date;
  if (id === 'etsy') $('#date-main').removeAttribute('max'); else $('#date-main').max = S.asOf;
  $('#today-text').textContent = shortDate(S.asOf);
  $('#asof').value = S.asOf;
  $('#date-why').textContent = id === 'usps'
    ? 'Each company starts the clock on a different date. USPS counts from mailing. We use the 15-day wait for Priority Mail, Ground Advantage and insured mail; Priority Mail Express is 7 days.'
    : 'Each company starts the clock on a different date. Use the wrong one and you could miss your deadline.';
}

function paintPlan() {
  const pl = S.plan = buildPlan(input(), table, asOf());
  const e = pl.entity;
  $('#h-4').textContent = pl.h1 || pl.out.headline;
  $('#plan-sub').hidden = !pl.sub; $('#plan-sub').textContent = pl.sub || '';
  $('#plan-quiet').hidden = !pl.quiet; $('#plan-quiet').textContent = pl.quiet || '';
  const showCount = pl.daysLeft != null && pl.kind !== 'closed';
  $('#countdown').hidden = !showCount;
  if (showCount) { $('#days-left').textContent = `${pl.daysLeft} day${pl.daysLeft === 1 ? '' : 's'} left`; $('#days-until').textContent = `until ${shortDate(pl.deadline)}`; }
  const closedView = pl.kind === 'closed' && !S.closedContact;
  $('#plan-rows').hidden = closedView;
  $('#plan-rows').innerHTML = (pl.rows || []).map(r => `<li class="row ${r.state}"><span class="row-key">${r.key}</span><span class="row-text">${r.text}</span><span class="row-state">${{ ready: 'Ready', wait: 'Wait', urgent: 'Urgent', closed: 'Closed' }[r.state]}</span></li>`).join('');
  $('#plan-closed').hidden = !closedView;
  $('#plan-closed').textContent = closedView ? `The deadline has passed, so we won’t write a message that suggests you’re on time. You can still contact ${e.name} directly.` : '';
  $('#plan-checked').textContent = shortDate(e.last_verified, false);
  const src = $('#plan-source'); src.href = e.source_url; src.textContent = new URL(e.source_url).hostname.replace(/^www\./, '');
  const ics = $('#ics');
  ics.hidden = !pl.deadline || pl.kind === 'closed';
  if (pl.deadline && pl.kind !== 'closed') {
    const text = buildIcs({ date: pl.deadline, title: e.id === 'etsy' ? 'Deadline: open an Etsy case' : `Deadline: contact ${e.name} about a missing package`, description: (e.id === 'etsy' ? 'Follow the date Etsy shows on your order.' + '\n' : '') + `${pl.rows.map(r => `${r.key}: ${r.text}`).join('\n')}\nRule checked ${e.last_verified}: ${e.source_url}\nNot legal advice.`, url: e.source_url, uid: `claimkit-${e.id}-${pl.deadline}@local` });
    if (ics.dataset.url) URL.revokeObjectURL(ics.dataset.url);
    ics.dataset.url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
    ics.href = ics.dataset.url; ics.dataset.ics = text;
  }
  $('#plan-why').textContent = whyText(pl, input());
  setupReplay(pl);
}

function whyText(pl, i) {
  const e = pl.entity, o = pl.out;
  const parts = [];
  if (e.id === 'usps') parts.push(`USPS counts from the mailing date${i.shippedDate ? `, ${fmtDate(i.shippedDate)}` : ''}: a Missing Mail search can start 7 days after mailing, an insurance claim after 15 days, and claims close after 60 days.`);
  else if (e.id === 'etsy' && o.caseOpens) {
    parts.push(e.steps[1].detail);
    parts.push(e.steps[2].detail.split(' Refunds processed')[0]);
  }
  else if (o.deadline) parts.push(`${e.name}’s deadline is ${fmtDate(o.deadline)}, counted from the date you entered.`);
  parts.push(`Checked ${e.last_verified} on the official page.`);
  return parts.join(' ');
}

function paintChecks() {
  const n = ['chk-place', 'chk-people', 'chk-mail'].filter(id => $('#' + id).checked).length;
  $('#chk-count').textContent = `${n} of 3 checked`;
}

function paintMessage() {
  if (!S.plan) S.plan = buildPlan(input(), table, asOf());
  const pl = S.plan, e = pl.entity, gate = messageGate(pl);
  $('#msg-ready').hidden = !gate.ok;
  $('#msg-blocked').hidden = gate.ok;
  const off = $('#msg-official'); off.href = (pl.out.template && pl.out.template.officialUrl) || e.file_url || e.source_url;
  off.textContent = e.id === 'usps' ? 'Open the USPS Missing Mail form' : `Open ${e.name}’s official page`;
  if (e.id === 'usps' && e.missing_mail_search) off.href = e.missing_mail_search.source_url;
  if (!gate.ok) {
    $('#h-6').textContent = pl.kind === 'closed' ? `Who to contact at ${e.name}` : `Your message opens ${shortDate(pl.out.waitUntil)}`;
    $('#msg-body').textContent = '';
    $('#msg-blocked').innerHTML = `${gate.reason} <a href="${off.href}" rel="noopener noreferrer" target="_blank">${off.textContent}</a>`;
    return;
  }
  $('#h-6').textContent = 'Your message is ready';
  $('#msg-body').textContent = e.id === 'usps' ? 'Add your details below, then copy it into the USPS Missing Mail form or an email.' : `Add your details below, then copy it into ${e.name}’s form or an email.`;
  const t = pl.out.template;
  const box = $('#msg-fields');
  const needed = PLACEHOLDER_FIELDS.filter(f => t.body.includes(f.token) || t.subject.includes(f.token));
  if (box.dataset.for !== t.id) {
    box.dataset.for = t.id;
    box.innerHTML = needed.map(f => `<label class="field"><span>${f.label}</span><input type="${f.type || 'text'}" data-key="${f.key}" autocomplete="off" ${f.ph ? `placeholder="${f.ph}"` : ''}></label>`).join('');
    for (const inp of box.querySelectorAll('input')) {
      inp.value = S.fields[inp.dataset.key] || (S.demo && inp.dataset.key === 'tracking' ? 'DEMO-0000-0000-0000' : '');
      if (inp.value) S.fields[inp.dataset.key] = inp.value;
      for (const ev of ['input', 'change']) inp.addEventListener(ev, () => { S.fields[inp.dataset.key] = inp.value.trim(); renderDraft(); });
    }
  }
  const nexts = nextLines(pl);
  $('#next-lines').innerHTML = nexts.map(l => `<li>${l}</li>`).join('');
  renderDraft();
}

function filled() {
  const t = S.plan.out.template;
  let subject = t.subject, body = t.body;
  for (const f of PLACEHOLDER_FIELDS) {
    const raw = S.fields[f.key]; const v = raw && f.type === 'date' ? (/^\d{4}-\d{2}-\d{2}$/.test(raw) ? fmtDate(raw) : '') : raw;
    if (v) { subject = subject.split(f.token).join(v); body = body.split(f.token).join(v); }
  }
  return { subject, body };
}

function renderDraft() {
  const { subject, body } = filled();
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const mark = s => esc(s).replace(BLANK_RE, (_, w) => `<mark>${w}</mark>`);
  $('#msg-subject').innerHTML = `Subject: ${mark(subject)}`;
  $('#msg-text').innerHTML = mark(body);
  const n = countBlanks(subject) + countBlanks(body);
  $('#blanks').textContent = n ? `${n} blank${n === 1 ? '' : 's'} left` : 'No blanks left';
  $('#copied').textContent = '';
  if (S.step === 6) { $('#primary').textContent = 'Copy message'; }
}

function nextLines(pl) {
  const e = pl.entity;
  const first = e.id === 'usps' ? 'USPS starts a Missing Mail search. If it was insured, file a claim too.' : `Then: ${(e.steps[1] || e.steps[0]).title.replace(/\.$/, '')}.`;
  const keep = e.id === 'usps' ? 'Keep your mailing receipt and proof of value.' : 'Keep your order details, tracking page and any photos.';
  const dl = pl.deadline ? `Your deadline is ${shortDate(pl.deadline)}. Set a reminder.` : 'Watch for a reply from the company.';
  return [first, keep, dl];
}

async function copyMessage() {
  const { subject, body } = filled();
  const text = `Subject: ${subject}\n\n${body}`;
  window.__lastCopied = text;
  try { await navigator.clipboard.writeText(text); } catch { /* clipboard may be blocked; the text is still on screen */ }
  $('#primary').textContent = 'Copied, not sent';
  $('#copied').textContent = 'Message copied. Nothing was sent.';
}

// ---------- example replay (demo-kit gates kept: the replay stops at the look gate) ----------
function setupReplay(pl) {
  const root = $('#replay');
  const can = S.demo && pl.kind === 'open' && window.DemoKit;
  root.hidden = !can;
  if (player) { player.reset(); player = null; }
  if (!can) return;
  const i = SAMPLE, o = pl.out;
  const marks = [
    { id: 'mailed', date: i.shippedDate, title: 'Mailed' },
    { id: 'search', date: '2026-10-08', title: 'Missing Mail search opens' },
    { id: 'wait', date: o.waitUntil, title: 'Insurance claims open' },
    { id: 'delivered', date: i.deliveredDate, title: 'Said delivered' },
    { id: 'look', date: null, title: 'Quick checks' },
    { id: 'deadline', date: o.deadline, title: 'Deadline' },
  ];
  const paint = cur => {
    let on = true;
    $('#rp-tl').innerHTML = marks.map(m => { const li = `<li class="tl-item${on ? ' on' : ''}${m.id === cur ? ' current' : ''}"><span class="tl-date">${m.date ? shortDate(m.date, false) : 'You'}</span><span class="tl-title">${m.title}</span></li>`; if (m.id === cur) on = false; return li; }).join('');
  };
  const idle = () => { $('#rp-caption').textContent = 'Press Play. The timeline stops at the quick checks until you confirm.'; paint(null); };
  idle();
  const steps = [
    { ms: 0, id: 'mailed', label: `Mailed ${fmtDate(i.shippedDate)}.` },
    { ms: 900, id: 'search', label: 'A Missing Mail search can start 7 days after mailing.' },
    { ms: 900, id: 'wait', label: `Insurance claims open ${fmtDate(o.waitUntil)}, 15 days after mailing.` },
    { ms: 900, id: 'delivered', label: `Tracking said delivered ${fmtDate(i.deliveredDate)}, but it isn’t here.` },
    { ms: 900, id: 'look', label: 'Quick checks first. The replay waits here for you.', gate: true },
    { ms: 700, id: 'deadline', label: `Deadline ${fmtDate(o.deadline)}. The message is ready.` },
  ];
  const gate = $('#rp-gate');
  player = window.DemoKit.player({
    steps, live: $('#rp-live'),
    render(_, s) { $('#rp-caption').textContent = s.label; paint(s.id); },
    reset() { idle(); gate.hidden = true; },
    onState(s) { gate.hidden = s !== 'gated'; },
  });
  window.DemoKit.bind(player, { root, play: $('#rp-play'), reset: $('#rp-reset'), step: $('#rp-step'), playLabel: 'Play the timeline', pauseLabel: 'Pause', againLabel: 'Play again' });
  gate.onclick = () => { if (player && player.state === 'gated') player.resume(); };
  root.setAttribute('data-dk-state', 'idle');
  gate.hidden = true;
}

// ---------- events ----------
function resetAll() {
  Object.assign(S, { demo: false, buy: null, carrier: null, scan: null, sig: null, dest: null, date: '', contacted: '', asOf: todayLocal(), checked: false, fields: {}, plan: null, softStop: null, closedContact: false });
  for (const el of $$('input[type=radio], input[type=checkbox]')) el.checked = false;
  for (const el of $$('input[type=date]')) el.value = '';
  $('#msg-fields').dataset.for = '';
  $('#carrier-q').hidden = true; $('#unsure-help').hidden = true;
  show(1);
}

document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.name === 'buy') { S.buy = t.value; S.carrier = null; for (const r of $$('input[name=carrier]')) r.checked = false; $('#carrier-q').hidden = S.buy !== 'self'; $('#unsure-help').hidden = S.buy !== 'unsure'; S.date = ''; S.dest = null; }
  if (t.name === 'carrier') { S.carrier = t.value; S.date = ''; }
  if (t.name === 'scan') { S.scan = t.value; paintTracking(); }
  if (t.name === 'sig') S.sig = t.value;
  if (t.name === 'dest') S.dest = t.value;
  if (t.id === 'date-main') S.date = t.value;
  if (t.id === 'contacted') S.contacted = t.value;
  if (t.id === 'asof' && t.value) { S.asOf = t.value; $('#today-text').textContent = shortDate(S.asOf); if (entityId() === 'etsy') $('#date-main').removeAttribute('max'); else $('#date-main').max = S.asOf; }
  if (t.type === 'checkbox') paintChecks();
  paintBar();
});
document.addEventListener('input', ev => { if (ev.target.id === 'date-main') { S.date = ev.target.value; paintBar(); } });

$('#primary').addEventListener('click', () => {
  if ($('#primary').disabled) return;
  const st = S.step;
  if (st === 2 && S.softStop) return resetAll();
  if (st === 4 && S.plan && S.plan.kind === 'closed') { S.closedContact = true; return show(6); }
  if (st === 6) return messageGate(S.plan).ok ? copyMessage() : resetAll();
  show(st + 1);
});
$('#back').addEventListener('click', () => {
  if (S.demo && S.step === 4) return resetAll();
  show(Math.max(1, S.step - 1));
});
$('#skip-checks').addEventListener('click', () => { S.checked = true; show(6); });
$('#change-today').addEventListener('click', ev => { const w = $('#asof-wrap'); w.hidden = !w.hidden; ev.currentTarget.setAttribute('aria-expanded', String(!w.hidden)); if (!w.hidden) $('#asof').focus(); });
$('#see-example').addEventListener('click', () => { S.demo = true; S.fields = {}; $('#msg-fields').dataset.for = ''; show(4); });
$('#exit-example').addEventListener('click', resetAll);

$('#foot-date').textContent = table.last_verified;
show(1, { focus: false });
document.body.dataset.ready = '1';
