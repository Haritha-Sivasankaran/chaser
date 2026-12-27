// Choose your chaser: three characters, their drawings, and the panel to choose one.
import { t } from './i18n.mjs';

const K = '#2a1458';
// Drawn on a 120 x 120 square with the face at (60, 52). The same face sits in the auto.
// `look` follows the pointer, `lids` show in a blink, and `open` is the mouth while the chaser speaks.
const eyes = (x, y, size, lids) => `<g class="look"><circle cx="${x}" cy="${y}" r="${size}" fill="${K}" stroke="none"/><circle cx="${120 - x}" cy="${y}" r="${size}" fill="${K}" stroke="none"/></g>${lids.split(/(?=M)/).map((lid) => `<path class="lids" d="${lid}" fill="none" stroke-width="4"/>`).join('')}`;
const mouth = (shut, y, wide) => `${shut}<ellipse class="open" cx="60" cy="${y}" rx="${wide}" ry="6.500" fill="#dd1f67" stroke-width="3"/>`;
const CHASERS = {
  friend: { name: 'chaserFriend', line: 'chaserFriendLine', shirt: '#ff5a36',
    face: `<path d="M27 96V50Q27 16 60 16T93 50V96Z" fill="${K}"/><circle cx="60" cy="52" r="27" fill="#b5713f"/><path d="M33 50Q36 24 64 24 58 42 33 50ZM64 24Q84 26 87 50 72 44 64 24Z" fill="${K}"/><path d="M44 46q5-3 9 0" fill="none" stroke-width="3"/><path class="brow" d="M67 46q5-3 9 0" fill="none" stroke-width="3"/>${eyes(49, 54, 3.5, 'M45 54q4 4 8 0M67 54q4 4 8 0')}${mouth('<path class="shut" d="M50 66q10 8 20 0" fill="none" stroke-width="4"/>', 68, 7)}`,
    clothes: '<path d="M14 124Q16 88 46 84L60 98 74 84Q104 88 106 124Z" fill="#ff5a36"/>' },
  amma: { name: 'chaserAmma', line: 'chaserAmmaLine', shirt: '#dd1f67',
    face: `<circle cx="60" cy="16" r="14" fill="${K}"/><circle cx="47" cy="11" r="5" fill="#fff" stroke-width="3"/><circle cx="73" cy="11" r="5" fill="#fff" stroke-width="3"/><circle cx="60" cy="52" r="29" fill="${K}"/><circle cx="60" cy="54" r="26" fill="#a5603a"/><path d="M34 50Q38 26 60 26 60 38 34 50ZM86 50Q82 26 60 26 60 38 86 50Z" fill="${K}"/><circle cx="60" cy="43" r="3.5" fill="#dd1f67" stroke="none"/><path d="M43 47l11 3" fill="none" stroke-width="4"/><path class="brow" d="M77 47l-11 3" fill="none" stroke-width="4"/>${eyes(50, 57, 3.2, 'M46 57h8M66 57h8')}<g class="specs" fill="none" stroke-width="2.5"><circle cx="49" cy="58" r="8.5"/><circle cx="71" cy="58" r="8.5"/><path d="M57.5 57q2.5-2 5 0"/></g>${mouth('<path class="shut" d="M52 68q8 3 16 0" fill="none" stroke-width="4"/>', 69, 7)}<circle cx="33" cy="64" r="4" fill="#ffc21a" stroke-width="3"/><circle cx="87" cy="64" r="4" fill="#ffc21a" stroke-width="3"/>`,
    clothes: '<path d="M14 124Q16 88 46 82L60 94 74 82Q104 88 106 124Z" fill="#17a673"/><path d="M80 84Q102 90 106 124H40Q70 112 80 84Z" fill="#dd1f67"/><path d="M78 86Q70 112 40 123" fill="none" stroke="#ffc21a" stroke-width="5"/>' },
  driver: { name: 'chaserDriver', line: 'chaserDriverLine', shirt: '#c9a066',
    face: `<circle cx="60" cy="52" r="27" fill="#8a4b2c"/><path d="M33 48Q32 20 62 20 90 22 87 48 78 36 60 38 42 38 33 48Z" fill="${K}"/>${eyes(50, 51, 3.2, 'M46 52q4-3 8 0M66 52q4-3 8 0')}<path d="M42 64Q50 56 60 61 70 56 78 64 68 69 60 65 52 69 42 64Z" fill="${K}" stroke-width="2"/>${mouth('<path class="shut" d="M50 70q10 9 20 0Z" fill="#fff" stroke-width="3"/>', 72, 8)}`,
    clothes: '<path d="M14 124Q16 88 46 82H74Q104 88 106 124Z" fill="#c9a066"/><path d="M42 82Q60 104 78 82L86 92Q60 120 34 92Z" fill="#dd1f67"/><path d="M48 92l-4 9M60 97v11M72 92l4 9" stroke="#fff" stroke-width="3"/>' },
};
const NAMES = Object.keys(CHASERS);
export const known = (who) => (NAMES.includes(who) ? who : 'friend');

const lines = (width, inside) => `<g stroke="${K}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">${inside}</g>`;
export const portrait = (who) => `<span class="portrait" data-who="${who}"><svg class="head" viewBox="0 0 120 120" aria-hidden="true">${lines(6, CHASERS[who].face)}</svg><svg viewBox="0 0 120 120" aria-hidden="true">${lines(6, CHASERS[who].clothes)}</svg></span>`;

// Every drawn auto shows the same symbol, so changing it once changes the driver everywhere.
export function seat(who) {
  document.getElementById('face').innerHTML = lines(7, CHASERS[who].face);
  document.documentElement.style.setProperty('--shirt', CHASERS[who].shirt);
}

// The button that shows who is chasing, and opens the panel.
export function badge(button, who) {
  const name = t(CHASERS[who].name);
  button.innerHTML = `${portrait(who)}<span class="name"></span><svg class="icon" aria-hidden="true"><use href="#i-down"/></svg>`;
  button.querySelector('.name').textContent = name;
  button.setAttribute('aria-label', `${t('chaserTitle')} ${name}`);
}

// Recorded once with scripts/voices.mjs.
export const voiceLine = (language, name) => `/voices/${language.slice(0, 2)}-${name}.mp3`;

// Three faces to choose from, and what the chosen one has to say. Choosing one plays that line.
export const sample = new Audio();
export const hush = () => sample.pause();
let groups = 0;
export function chooser(box, chosen, language, onChoose) {
  const group = `chaser${++groups}`;
  box.className = 'chooser';
  box.innerHTML = `<div class="faces" role="radiogroup">${NAMES.map((who) => `<label><input type="radio" name="${group}" value="${who}">${portrait(who)}<span class="name"></span></label>`).join('')}</div><button class="line" type="button"><svg class="icon" aria-hidden="true"><use href="#i-sound"/></svg><span aria-live="polite"></span></button>`;
  box.querySelector('.faces').setAttribute('aria-label', t('chaserTitle'));
  const line = box.querySelector('.line');
  const show = (who) => {
    line.lastChild.textContent = t(CHASERS[who].line);
    line.style.setProperty('--at', NAMES.indexOf(who));
  };
  const play = (who) => {
    sample.src = voiceLine(language, who);
    sample.play().catch(() => {}); // the line is on the page too
  };
  box.querySelectorAll('label').forEach((label) => {
    const input = label.firstChild;
    label.lastChild.textContent = t(CHASERS[input.value].name);
    input.checked = input.value === chosen;
    input.addEventListener('change', () => { show(input.value); play(input.value); onChoose(input.value); });
  });
  line.addEventListener('click', () => play(box.querySelector('input:checked').value));
  show(chosen);
}
