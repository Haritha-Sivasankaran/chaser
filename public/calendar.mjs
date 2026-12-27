// Puts a due date in the person's own calendar: a file every calendar app opens, or a Google Calendar link.
import { monthName, weekday } from './i18n.mjs';

const compact = (date) => date.replaceAll('-', '');
export const nextDay = (date) => new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);

// Calendar files allow 75 bytes on a line, and one Hindi letter is three of them.
export function foldLine(line) {
  const out = [];
  let now = '', size = 0;
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length;
    if (size + bytes > 73) { out.push(now); now = ' '; size = 1; }
    now += letter; size += bytes;
  }
  return [...out, now].join('\r\n');
}

const plain = (text = '') => text.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');

// A whole day has no hour or time zone in it, so it stays on the right date in Kolkata and everywhere else.
// The same task always has the same UID and a higher SEQUENCE, so adding it again moves the old entry.
export function makeIcs({ id, title, date, about, sequence = 0, now = new Date() }) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const alarm = (when) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${plain(title)}`, `TRIGGER:${when}`, 'END:VALARM'];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chaser//Chaser//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-TIMEZONE:Asia/Kolkata',
    'BEGIN:VEVENT', `UID:${id}`, `SEQUENCE:${sequence}`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${compact(nextDay(date))}`,
    `SUMMARY:${plain(title)}`, `DESCRIPTION:${plain(about)}`, 'TRANSP:TRANSPARENT',
    ...alarm('-PT5H'), ...alarm('PT8H'), // 7 the evening before, 8 that morning
    'END:VEVENT', 'END:VCALENDAR', ''].map(foldLine).join('\r\n');
}

export const googleLink = ({ title, date, about }) => 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
  action: 'TEMPLATE', text: title, dates: `${compact(date)}/${compact(nextDay(date))}`, details: about, ctz: 'Asia/Kolkata' });

export function saveIcs(ics) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new File([ics], 'chaser.ics', { type: 'text/calendar' })), download: 'chaser.ics' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000); // iPhones read the file after the tap
}

/* ---------- the wall calendar ---------- */

const leaf = (date) => {
  const page = Object.assign(document.createElement('div'), { className: 'leaf' });
  const at = date && new Date(date + 'T00:00');
  const line = (tag, text) => page.append(Object.assign(document.createElement(tag), { textContent: text }));
  line('b', at ? monthName(at) : ' ');
  line('strong', at ? at.getDate() : '?');
  line('span', at ? weekday(at) : ' ');
  return page;
};

// The old leaf is torn off and flutters down; the new date is under it.
export function turnTo(pad, date, calm) {
  const old = pad.querySelector('.leaf:last-child');
  pad.querySelectorAll('.leaf').forEach((one) => one !== old && one.remove());
  const fresh = leaf(date);
  pad.prepend(fresh);
  if (!old || calm) return old?.remove();
  const away = old.animate([
    { transform: 'none' }, { transform: 'rotate(-7deg) translateY(6px)', offset: .16, easing: 'ease-in' },
    { transform: 'translate(-34px, 60px) rotate(-24deg)', opacity: 1, offset: .5 }, { transform: 'translate(24px, 150px) rotate(16deg)', opacity: 0 },
  ], { duration: 620, fill: 'both' });
  setTimeout(() => old.remove(), 640);
  return away;
}

// The number jumps up, hangs for a moment and lands hard enough to make the whole pad swing on its nail.
export function dropDate(pad) {
  const number = pad.querySelector('.leaf strong');
  number.animate([
    { transform: 'none' }, { transform: 'scale(1.15, .8) translateY(8px)', offset: .16 },
    { transform: 'translateY(-64px) rotate(-10deg) scale(1.1)', offset: .42, easing: 'ease-out' }, { transform: 'translateY(-66px) rotate(8deg) scale(1.1)', offset: .62, easing: 'cubic-bezier(.7, 0, 1, .6)' },
    { transform: 'scale(1.35, .62) translateY(14px)', offset: .78 }, { transform: 'scale(.94, 1.08)', offset: .9 }, { transform: 'none' },
  ], { duration: 820 });
  pad.animate([{ transform: 'none' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(-3.5deg)' }, { transform: 'rotate(2deg)' }, { transform: 'none' }], { duration: 620, delay: 640, easing: 'ease-in-out' });
}
