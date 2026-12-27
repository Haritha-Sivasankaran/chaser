// Opens the person's own WhatsApp, email or phone app with everything filled in. Chaser sends nothing itself.

const latin = (text) => text.replace(/\p{Nd}/gu, (d) => (d <= '9' ? d : (d.codePointAt(0) - 6) & 15)); // १ and ௧ become 1

// Reads a phone number the way people in India write them. Gives what to dial, and the WhatsApp number when it is a mobile.
export function readPhone(written) {
  const text = latin(written).trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  const parts = text.replace(/^\+/, '').split(/\D+/).filter(Boolean);
  let abroad = text.startsWith('+');
  if (!abroad && digits.startsWith('00')) { digits = digits.slice(2); abroad = true; }
  if (abroad && !digits.startsWith('91')) return /^[1-9]/.test(digits) && digits.length >= 8 && digits.length <= 15 ? { kind: 'abroad', dial: `+${digits}`, whatsapp: digits } : null;
  if (abroad || (digits.length === 12 && /^91[1-9]/.test(digits))) {
    digits = digits.slice(2);
    if (parts[0] === '91' || parts[0] === '0091') parts.shift();
  }
  const zero = digits.startsWith('0');
  digits = digits.replace(/^0/, '');
  if (/^18[06]0\d{6,7}$/.test(digits)) return { kind: 'free', dial: digits };
  if (digits.length !== 10) return !zero && !abroad && /^(1\d{2,4}|[2-6]\d{5,7})$/.test(digits) ? { kind: 'short', dial: digits } : null;
  if (!/^[1-9]/.test(digits)) return null;
  // 080 2345 6789 and 0821-2345678 are landlines, though they start like mobile numbers.
  const area = parts.length > 1 ? parts[0].replace(/^0/, '').length : 0;
  const landline = digits < '6' || (/^(79|80)[2-6]/.test(digits) && (zero || area === 2)) || (zero && area >= 2 && area <= 4 && parts[0].startsWith('0'));
  return landline ? { kind: 'landline', dial: `+91${digits}` } : { kind: 'mobile', dial: `+91${digits}`, whatsapp: `91${digits}` };
}

// A phone number in a task or a document. Numbers that follow words such as "account" are something else.
const OTHER = /(account|a\/c|acct|consumer|customer|bill|ref(erence)?|policy|loan|order|invoice|aadhaar|card|receipt|meter|connection|application|id)\b[^\n]{0,18}$/i;
export function findPhone(text) {
  const plain = latin(text);
  const found = new Map();
  for (const { 0: run, index } of plain.matchAll(/(?<![\w@./-])\+?\d(?:[ .()-]{0,2}\d){9,13}(?![\w@/])/g)) {
    const phone = readPhone(run);
    if (!phone || phone.kind === 'short' || (phone.kind === 'landline' && !/^(0|\+|91)/.test(run)) || OTHER.test(plain.slice(0, index))) continue;
    found.set(phone.dial, { ...phone, written: run.trim() });
  }
  const all = [...found.values()];
  // An office's own line first. Of several mobiles, none can be told to be the right one.
  return (all.find((x) => x.kind === 'free') || all.find((x) => x.kind === 'landline') || (all.length === 1 ? all[0] : null))?.written || '';
}

export const isEmail = (text) => /^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(text) && text.length <= 254;
export function findEmail(text) {
  const all = new Set((text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map((x) => x.toLowerCase()));
  return all.size === 1 ? [...all][0] : '';
}

const encode = (text) => encodeURIComponent(text.toWellFormed?.() ?? text);

export const whatsappLink = (text, phone) => `https://wa.me/${phone?.whatsapp || ''}?text=${encode(text)}`;
export const callLink = (phone) => `tel:${phone.dial}`;
// Windows cuts off links of more than about 2,000 characters, so a long message is left out and pasted instead.
export function emailLink({ to = '', subject = '', text }, limit = /Windows/.test(globalThis.navigator?.userAgent) ? 1900 : 30000) {
  const start = `mailto:${encode(to).replace('%40', '@')}?subject=${encode(subject)}`;
  const whole = `${start}&body=${encode(text.replace(/\r\n?|\n/g, '\r\n'))}`;
  return whole.length <= limit ? { link: whole, cut: false } : { link: start, cut: true };
}

export function follow(link) {
  const a = Object.assign(document.createElement('a'), { href: link, rel: 'noopener' });
  if (link.startsWith('https:')) a.target = '_blank'; // Chaser stays open behind it
  a.click();
}

// The draft folds into a paper plane, dips to the button that was pressed and flies off. Resolves when it is away.
const PLANE = '<svg viewBox="0 0 64 48"><path d="M2 22 62 2 44 46 28 32z" fill="#fff"/><path d="M62 2 28 32l-2 13 8-8" fill="#8fdfff"/><path d="M2 22 62 2 44 46 28 32zM62 2 28 32l-2 13 8-8" fill="none" stroke="#2a1458" stroke-width="3" stroke-linejoin="round"/></svg>';
export async function fly(from, button) {
  const a = from.getBoundingClientRect(), b = button.getBoundingClientRect();
  const height = Math.min(a.height, innerHeight * .5);
  const middle = Math.min(Math.max(a.top + a.height / 2, height / 2 + 60), innerHeight - height / 2 - 60);
  const air = Object.assign(document.createElement('div'), { className: 'air', ariaHidden: 'true' });
  air.innerHTML = `<div class="paper"><i></i><i></i></div><div class="plane">${PLANE}</div>`;
  const [paper, plane] = air.children;
  paper.style.cssText = `left:${a.left}px;top:${middle - height / 2}px;width:${a.width}px;height:${height}px`;
  const x = a.left + a.width / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
  document.body.append(air);
  const at = (px, py, turn, size) => `translate(${px - 48}px, ${py - 36}px) rotate(${turn}deg) scale(${size})`;
  const [left, right] = paper.children;
  left.animate({ transform: ['perspective(900px)', 'perspective(900px) rotateY(82deg)'] }, { duration: 210, easing: 'ease-in', fill: 'both' });
  right.animate({ transform: ['perspective(900px)', 'perspective(900px) rotateY(-82deg)'] }, { duration: 210, delay: 40, easing: 'ease-in', fill: 'both' });
  paper.animate({ transform: ['none', 'scale(.5, .3) rotate(-14deg)'], opacity: [1, 1, 0] }, { duration: 260, easing: 'ease-in', fill: 'both' });
  const flight = plane.animate([
    { transform: at(x, middle, 30, .2), opacity: 0 },
    { transform: at(x, middle, 12, 1.25), opacity: 1, offset: .2, easing: 'cubic-bezier(.4, 0, .6, 1)' },
    { transform: at(x - 26, middle + 14, 24, 1.05), opacity: 1, offset: .34, easing: 'cubic-bezier(.5, 0, .8, .6)' }, // draws back before it goes
    { transform: at(bx, by - 26, -4, .9), opacity: 1, offset: .68, easing: 'cubic-bezier(.3, .4, .7, 1)' },
    { transform: at(innerWidth + 90, by - innerHeight * .55, -38, .7), opacity: 1 },
  ], { duration: 640, delay: 170, fill: 'both' });
  button.animate({ transform: ['none', 'translateY(4px) scale(.96)', 'translateY(-3px) scale(1.03)', 'none'] }, { duration: 260, delay: 580, easing: 'ease-out' });
  await Promise.race([flight.finished, new Promise((done) => setTimeout(done, 950))]).catch(() => {});
  air.remove();
}
