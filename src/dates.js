// All civil dates are "YYYY-MM-DD" strings. Windows are inclusive of the end date.
const pad = n => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function isIsoDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (m < 1 || m > 12 || d < 1 || d > lastDay(y, m)) return false;
  return ymd(y, m, d) === s;
}

export function addDays(s, n) {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function addMonths(s, n) {
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return ymd(ny, nm, Math.min(d, lastDay(ny, nm)));
}

/** Convert a wait in hours into a first-eligible calendar date, rounding up to a whole day. */
export function addWaitHours(anchor, hours) {
  if (!hours) return anchor;
  return addDays(anchor, Math.ceil(hours / 24));
}

export function addBusinessDays(s, n) {
  let cur = s, added = 0;
  while (added < n) {
    cur = addDays(cur, 1);
    const dow = new Date(cur + 'T00:00:00Z').getUTCDay(); // 0 Sun .. 6 Sat
    if (dow !== 0 && dow !== 6) added++;
  }
  return cur;
}

export const fmtDate = s => {
  if (!isIsoDate(s)) return s || '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
};
