// Pure: build a one-event iCalendar file (RFC 5545) for a deadline. Generated on-device; nothing is sent.
const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
function fold(line) { const out = []; while (line.length > 75) { out.push(line.slice(0, 75)); line = ' ' + line.slice(75); } out.push(line); return out.join('\r\n'); }
export function buildIcs({ date, title, description = '', url = '', uid, stamp, alarm = '-P2D' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD');
  const d = date.replace(/-/g, '');
  const n = new Date(Date.parse(date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Says delivered isnt here//Claim kit//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid || `claimkit-${d}@local`}`, `DTSTAMP:${stamp || '20260101T000000Z'}`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n}`, `SUMMARY:${esc(title)}`,
    description && `DESCRIPTION:${esc(description)}`, url && `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:${alarm}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).map(fold);
  return lines.join('\r\n') + '\r\n';
}
