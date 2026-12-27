// Each finished task takes the auto to the next city, and the city's stamp is kept. There are no dates to
// keep up with. The road is only a drawing, not a map: twelve places on the way from Kochi to Darjeeling.
import { AUTO, still } from './scene.mjs';
import { t } from './i18n.mjs';

const K = '#2a1458';
const window_ = (x, y) => `<path d="M${x} ${y}v5" stroke-width="4"/>`;
const CITIES = [
  [() => t('cityKochi'), '#8fe0ff', '<path d="M13 42Q14 24 32 23T51 42Z" fill="#ffc21a"/><path d="M23 42V29M32 42V24M41 42V29"/><path d="M6 42H58L51 52H14Z" fill="#c98a4b"/><path d="M8 58q6-4 12 0t12 0 12 0 12 0" fill="none"/>'],
  [() => t('cityMysuru'), '#ffb3cf', `<path d="M10 54V34H54V54Z" fill="#fff3d6"/><path d="M24 34V26Q24 17 32 13 40 17 40 26V34Z" fill="#ff5a36"/><path d="M10 34Q10 26 15 24 20 26 20 34ZM44 34Q44 26 49 24 54 26 54 34Z" fill="#dd1f67"/><path d="M28 54V46Q28 41 32 41T36 46V54Z" fill="${K}"/>${window_(18, 42)}${window_(46, 42)}`],
  [() => t('cityChennai'), '#ffc21a', '<path d="M25 54L28 24H36L39 54Z" fill="#fff"/><path d="M27 34H37L38 43H26Z" fill="#dd1f67"/><path d="M27 24V16H37V24Z" fill="#8fe0ff"/><path d="M25 16Q32 6 39 16Z" fill="#dd1f67"/><path d="M12 14l7 3M12 27l7-3M52 14l-7 3M52 27l-7-3M12 55H52"/>'],
  [() => t('cityHyderabad'), '#a9e8cf', `<path d="M17 54V26H47V54Z" fill="#fff3d6"/><path d="M12 54V17H20V54ZM44 54V17H52V54Z" fill="#ffc21a"/><path d="M12 17Q16 5 20 17ZM44 17Q48 5 52 17Z" fill="#ff5a36"/><path d="M25 54V42Q25 34 32 34T39 42V54Z" fill="${K}"/><path d="M21 27H43"/>`],
  [() => t('cityMumbai'), '#8fe0ff', `<path d="M8 54V25H56V54Z" fill="#ffc21a"/><path d="M8 25V17H15V25ZM49 25V17H56V25ZM21 25V13H27V25ZM37 25V13H43V25Z" fill="#ff5a36"/><path d="M24 54V42Q24 33 32 33T40 42V54Z" fill="${K}"/><path d="M13 54V44Q13 40 16 40T19 44V54ZM45 54V44Q45 40 48 40T51 44V54Z" fill="${K}"/>`],
  [() => t('cityAhmedabad'), '#ffb3cf', '<path d="M34 7L54 27 34 47 14 27Z" fill="#dd1f67"/><path d="M34 7L54 27 34 47Z" fill="#ffc21a"/><path d="M14 27H54" fill="none"/><path d="M34 47Q30 53 22 51T10 57" fill="none"/><path d="M21 46l3 9M14 50l3 8" fill="none"/>'],
  [() => t('cityJaipur'), '#ffc21a', `<path d="M9 55V37H17V27H25V17Q32 8 39 17V27H47V37H55V55Z" fill="#ff8fb4"/>${[[32, 19], [24, 32], [32, 32], [40, 32], [16, 44], [24, 44], [32, 44], [40, 44], [48, 44]].map(([x, y]) => window_(x, y)).join('')}`],
  [() => t('cityDelhi'), '#a9e8cf', '<path d="M15 55V23H49V55H41V40Q41 31 32 31T23 40V55Z" fill="#ffc98f"/><path d="M12 16H52V23H12Z" fill="#ff5a36"/><path d="M22 9H42V16H22Z" fill="#ffc98f"/>'],
  [() => t('cityAgra'), '#8fe0ff', `<path d="M15 54V34H49V54Z" fill="#fff"/><path d="M23 34Q17 24 32 12 47 24 41 34Z" fill="#fff"/><path d="M32 12V7"/><path d="M7 54V22H11V54ZM53 54V22H57V54Z" fill="#fff"/><path d="M27 54V44Q27 38 32 38T37 44V54Z" fill="${K}"/>${window_(20, 43)}${window_(44, 43)}`],
  [() => t('cityVaranasi'), '#dd1f67', '<path d="M32 33Q21 22 32 7 43 22 32 33Z" fill="#ffc21a"/><path d="M9 34H55Q51 53 32 53T9 34Z" fill="#ff5a36"/><path d="M17 42Q32 48 47 42" fill="none"/>'],
  [() => t('cityKolkata'), '#ffc21a', '<path d="M5 47L18 17 32 32 46 17 59 47" fill="none"/><path d="M18 17V47M46 17V47M25 25V47M39 25V47M32 32V47M11 33V47M53 33V47" fill="none"/><path d="M4 45H60V51H4Z" fill="#dd1f67"/><path d="M8 58q6-4 12 0t12 0 12 0 12 0" fill="none"/>'],
  [() => t('cityDarjeeling'), '#ffb3cf', '<path d="M4 42L21 12 32 30 42 17 60 42Z" fill="#17a673"/><path d="M21 12L14 24 20 22 25 26 28 23Z" fill="#fff"/><path d="M10 52V38H24V32H38V52Z" fill="#8fe0ff"/><path d="M38 52V42H53V52Z" fill="#dd1f67"/><path d="M46 42V35"/><circle cx="17" cy="54" r="4" fill="#ffc21a"/><circle cx="32" cy="54" r="4" fill="#ffc21a"/><circle cx="47" cy="54" r="4" fill="#ffc21a"/>'],
];
export const STOPS = CITIES.length;
export const cityName = (number) => CITIES[number % STOPS][0]();

export const stampArt = (number) => {
  const [, colour, art] = CITIES[number % STOPS];
  return `<svg class="cityStamp" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="38" fill="${colour}" stroke="#fff" stroke-width="7"/><circle cx="42" cy="42" r="40" fill="none" stroke="${K}" stroke-width="3" stroke-dasharray="4 2.98"/><g transform="translate(12 11) scale(.94)" fill="${K}" stroke="${K}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${art}</g></svg>`;
};

// The stop `i`, in a road that turns back at the end of each row. Units are cells.
const spot = (i, across) => { const row = Math.floor(i / across), at = i % across; return [(row % 2 ? across - 1 - at : at) + .5, row]; };

// The road runs under every stop, bending round at the side of the map.
export function roadPath(across, line = .62) {
  let path = `M-.2 ${line}`;
  for (let row = 0; row < STOPS / across; row++) {
    const y = row + line, end = row % 2 ? 0 : across, out = row % 2 ? -.32 : across + .32;
    path += `L${end} ${y}` + (row < STOPS / across - 1 ? `C${out} ${y} ${out} ${y + 1} ${end} ${y + 1}` : `h${row % 2 ? -.2 : .2}`);
  }
  return path;
}

function tag(name, className, text = '') {
  const node = document.createElement(name);
  node.className = className;
  node.textContent = text;
  return node;
}

// `seen` is how many stamps were there when the map was last open; the auto drives on from that stop.
export function drawJourney(box, stamps, seen, across) {
  const count = stamps.length;
  box.querySelector('.far').textContent = count ? t('journeyLine', { count: Math.min(count, STOPS), city: cityName(count) }) : t('journeyStart', { city: cityName(0) });
  const map = box.querySelector('.map');
  map.style.setProperty('--across', across);
  const list = tag('ol', '');
  CITIES.forEach((_, i) => {
    const visits = Math.floor(count / STOPS) + (i < count % STOPS ? 1 : 0);
    const stop = tag('li', visits ? 'been' : i === count ? 'next' : 'ahead');
    const [x, y] = spot(i, across);
    stop.style.gridArea = `${y + 1} / ${Math.ceil(x)}`;
    stop.innerHTML = stampArt(i);
    stop.append(tag('span', 'name', cityName(i)));
    if (visits) stop.append(tag('span', 'vh', t('stamped')));
    if (visits > 1) stop.append(tag('b', '', `×${visits}`));
    list.append(stop);
  });
  const road = `<svg class="track" viewBox="0 0 ${across} ${STOPS / across}" preserveAspectRatio="none" aria-hidden="true"><path d="${roadPath(across)}"/><path class="dashes" d="${roadPath(across)}"/></svg>`;
  map.innerHTML = road + `<div class="auto" aria-hidden="true">${AUTO}</div>`;
  map.append(list);
  park(map, count, across);
  if (count > seen && !still()) driveOn(map, Math.max(seen, count - across), count, across);
}

// Where the auto stands after `count` finished tasks: at the last stamped city, or just before the first.
const standing = (count, across) => { if (!count) return [.16, 0, 1]; const i = (count - 1) % STOPS, [x, y] = spot(i, across); return [x, y, Math.floor(i / across) % 2 ? -1 : 1]; };
function park(map, count, across) {
  const [x, y, way] = standing(count, across);
  Object.assign(map.querySelector('.auto').style, { left: `${x / across * 100}%`, top: `${(y + .62) * across / STOPS * 100}%` });
  map.querySelector('.auto .car').style.scale = `${way} 1`;
}

function driveOn(map, from, to, across) {
  if (Math.floor((from - 1) / STOPS) !== Math.floor((to - 1) / STOPS)) from = to - 1 - (to - 1) % STOPS; // a new round starts at the first city
  const auto = map.querySelector('.auto'), path = map.querySelector('.track path');
  const [w, h] = [map.clientWidth / across, map.clientHeight * across / STOPS], end = standing(to, across);
  // The road as points, measured once: asking the browser for each point is slow on a phone.
  const all = path.getTotalLength(), road = Array.from({ length: 61 }, (_, i) => path.getPointAtLength(all * i / 60));
  const near = ([x, y]) => road.reduce((best, p, i) => { const gap = Math.hypot(p.x - x, (p.y - y - .62) * 2); return gap < best.gap ? { gap, i } : best; }, { gap: Infinity }).i;
  const points = [...road.slice(near(standing(from, across)), near(end)), { x: end[0], y: end[1] + .62 }];
  const moves = points.map((p) => ({ transform: `translate(${(p.x - end[0]) * w}px, ${(p.y - end[1] - .62) * h}px) translate(-50%, -82%)` }));
  const turns = points.map((p, i) => ({ scale: `${(points[i + 1] || p).x < p.x - .001 ? -1 : i < points.length - 1 ? 1 : end[2]} 1` }));
  const time = Math.min(2600, 900 * (to - from));
  const drive = { duration: time, delay: 250, easing: 'ease-in-out', fill: 'backwards' };
  auto.animate(moves, drive);
  auto.querySelector('.car').animate(turns, drive);
  auto.querySelectorAll('span.wheel').forEach((wheel) => wheel.animate([{ transform: 'none' }, { transform: `rotate(${360 * (to - from)}deg)` }], drive));
  const last = map.querySelectorAll('li')[(to - 1) % STOPS].querySelector('svg');
  last.animate([{ opacity: 0, transform: 'scale(1.9) rotate(-18deg)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 150 + time, easing: 'cubic-bezier(.3, 1.4, .6, 1)', fill: 'backwards' });
}

// The stamp on the page of a task that has just been finished.
export function drawStamp(box, stamps, task) {
  const at = stamps.findIndex((s) => s.task === task.id);
  box.hidden = at < 0;
  if (at < 0) return;
  box.querySelector('.pressed').innerHTML = stampArt(at);
  box.querySelector('.reached').textContent = t('journeyReached', { city: cityName(at) });
}
