// Direction A only. Display-text polish on top of app.js (which stays the single source of the answer):
// published-window wording, who-can-file wording from the source row, checked-date chip, friendlier paste and copy messages.
// Reads the DOM and the render event only. Sends nothing anywhere.
const $ = id => document.getElementById(id);
const fmt = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const pub = (text, name) => { const m = /^File within (.+?) of (.+)\.$/.exec(text || ''); return m ? `${name}’s published window: ${m[1]} from ${m[2]}.` : text; };
// Only what each official page says about who can file (entities.json: UPS recipient_note + notes; FedEx recipient_note).
function whoCanFile(e, a) {
  if (!e) return null;
  if (e.id === 'ups') return 'UPS’s File a Claim page says recipients may file as a guest. If the shipper has blocked recipient claims, contact the shipper.';
  if (e.id === 'fedex' && e.recipient_note) return `FedEx’s official page lists two options: ${e.recipient_note.text.replace(/^FedEx has /, '').replace(/\.$/, '')}.`;
  return null;
}
document.addEventListener('ck:render', ev => {
  const { a, entity: e } = ev.detail;
  const why = whoCanFile(e, a);
  if (why) { $('why').textContent = why; $('faq-who').textContent = why; }
  for (const id of ['date-text', 'next']) { const n = $(id); if (n) n.textContent = pub(n.textContent, a.name); }
  $('deadlines').querySelectorAll('.what').forEach(n => { n.textContent = pub(n.textContent, a.name); });
  const chip = $('checked-chip'), v = a.source && fmt(a.source.lastVerified);
  chip.hidden = !v; chip.textContent = v ? `Checked ${v}` : '';
  $('copy-note').textContent = 'Copies text only. Nothing is sent.';
});
// A failed copy: say what to do, not just that it failed.
new MutationObserver(() => {
  const note = $('copy-note');
  if ($('copy-label').textContent === 'Text selected') note.textContent = 'Your browser blocked copying. The message is selected: press Ctrl+C (⌘C on Mac), then paste it.';
}).observe($('copy-label'), { childList: true, characterData: true, subtree: true });
// Paste problems: one plain next step under the warning chip.
const HELP = [
  [/more than one number/i, 'Pick yours below, or delete the extra numbers.'],
  [/doesn’t look like|doesn't look like/i, 'Use the number from your tracking page or email, or paste the whole tracking page.'],
  [/no tracking or order number in that text/i, 'Paste the number itself, or the page text that includes it.'],
  [/order number · store unknown|more than one match/i, 'Pick the store or carrier below.'],
  [/paste a tracking or order number first/i, 'You can find it on your tracking page, in the shipping email, or on the order page.'],
];
new MutationObserver(() => {
  // app.js says "Paste a number first" on submit even when there is text it could not read: say what is true.
  if (/^paste a tracking or order number first/i.test($('chip-out').textContent) && $('paste').value.trim()) $('chip-out').textContent = 'This doesn’t look like a tracking or order number';
  const t = $('chip-out').textContent, h = HELP.find(([re]) => re.test(t));
  $('paste-help').textContent = h ? h[1] : '';
}).observe($('chip-out'), { childList: true, characterData: true, subtree: true });
