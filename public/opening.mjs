// The opening scene of the home page. The auto comes in fast, brakes hard, the notes jump out of its way, and it
// parks with a nudge that every button feels. After that the street stays alive. The buttons work from the first
// frame, and a tap ends the scene.
import { honk } from './alive.mjs';
import { hop, still } from './scene.mjs';

const $ = (what) => document.querySelector(what);
const hero = $('.hero'), street = $('.hero .street');
const K = '#2a1458';
let playing = [], timers = [], life = 0, ended = true;

const later = (wait, run) => timers.push(setTimeout(run, wait));
const move = (node, frames, duration, delay = 0, more = {}) => {
  const moving = node.animate(frames, { duration, delay, fill: 'backwards', easing: 'ease-out', ...more });
  playing.push(moving);
  return moving;
};

/* ---------- the sky ---------- */

export function drawSky(hour = new Date().getHours()) {
  document.documentElement.dataset.sky = hour < 5 || hour >= 20 ? 'night' : hour < 10 ? 'morning' : hour < 16 ? 'day' : 'evening';
}

/* ---------- arriving ---------- */

function puff(x, y, size, dx, dy, delay) {
  const dust = document.createElement('i');
  dust.className = 'dust';
  dust.style.cssText = `left:${x}px;bottom:${y}px;width:${size}px;height:${size}px`;
  street.append(dust);
  move(dust, [{ transform: 'scale(.2)', opacity: 0 }, { transform: `translate(${dx * .5}px, ${dy * .6}px) scale(1)`, opacity: 1, offset: .3 }, { transform: `translate(${dx}px, ${dy}px) scale(1.5)`, opacity: 0 }], 850, delay).finished.then(() => dust.remove(), () => dust.remove());
}

// The city rushes past, and comes to a stop with the auto.
function rushIn(length) {
  const moving = street.getAnimations({ subtree: true }).filter((a) => ['roll', 'dash', 'spin'].includes(a.animationName));
  const from = performance.now();
  const slow = () => {
    const at = Math.min(1, (performance.now() - from) / length);
    if (ended || at === 1) return street.classList.add('parked');
    moving.forEach((a) => a.updatePlaybackRate((a.animationName === 'roll' ? 26 : 3.4) * (1 - at * at) + .05));
    timers.push(setTimeout(slow, 60));
  };
  street.classList.remove('parked');
  slow();
}

const nudge = (wait, by) => {
  const phone = innerWidth < 900;
  const [x, y] = phone ? [0, -9] : [-14, 0];
  [...hero.querySelectorAll('.first > .main, .ways > *')].filter((b) => b.offsetParent).forEach((button, i) => {
    const size = i ? by * .6 : by;
    move(button, [{ transform: 'none' }, { transform: `translate(${x * size}px, ${y * size}px) rotate(${phone ? 0 : -.8 * size}deg)`, offset: .22, easing: 'cubic-bezier(.4, 0, .4, 1)' }, { transform: `translate(${-x * size * .35}px, ${-y * size * .35}px)`, offset: .55 }, { transform: `translate(${x * size * .1}px, ${y * size * .1}px)`, offset: .8 }, { transform: 'none' }], 520, wait + (phone && !i ? 70 : i * 45));
  });
};

function settle() {
  ended = true;
  timers.forEach(clearTimeout);
  timers = [];
  playing.forEach((a) => { try { a.finish(); } catch {} });
  playing = [];
  removeEventListener('pointerdown', settle, true);
  street.classList.add('parked');
}

export function arrive(whole) {
  settle();
  clearTimeout(life);
  street.querySelectorAll('.passer').forEach((walker) => walker.remove());
  if (still()) return;
  ended = false;
  addEventListener('pointerdown', settle, true);
  const auto = street.querySelector('.auto'), car = auto.querySelector('.car');
  const wide = auto.offsetWidth, left = auto.offsetLeft, floor = street.clientHeight - auto.offsetTop - auto.offsetHeight;
  const start = -(left + wide * 1.3), over = Math.min(wide * .16, innerWidth - left - wide * .8);
  if (!whole) { // it has been seen: a quick arrival
    rushIn(560);
    move(auto, [{ transform: `translateX(${start}px)` }, { transform: `translateX(${over * .5}px)`, offset: .72 }, { transform: 'none' }], 780);
    move(car, [{ transform: 'rotate(-2deg)' }, { transform: 'rotate(-2deg)', offset: .5 }, { transform: 'rotate(5deg)', offset: .74 }, { transform: 'rotate(-1.500deg)', offset: .9 }, { transform: 'none' }], 860);
    nudge(700, .5);
    later(1100, () => { settle(); live(); });
    return;
  }
  rushIn(1050);
  // speed, brake, a moment on the front wheel, and back
  move(auto, [{ transform: `translateX(${start}px)`, easing: 'linear' }, { transform: `translateX(${start * .42}px)`, offset: .26, easing: 'cubic-bezier(.2, .7, .4, 1)' }, { transform: `translateX(${over}px)`, offset: .56 }, { transform: `translateX(${over}px)`, offset: .7, easing: 'cubic-bezier(.5, 0, .6, 1)' }, { transform: `translateX(${-wide * .03}px)`, offset: .86 }, { transform: `translateX(${wide * .008}px)`, offset: .94 }, { transform: 'none' }], 2000);
  move(car, [{ transform: 'rotate(-3deg)' }, { transform: 'rotate(-3deg)', offset: .3, easing: 'cubic-bezier(.3, 0, .3, 1)' }, { transform: 'rotate(15deg)', offset: .53 }, { transform: 'rotate(13deg)', offset: .63, easing: 'cubic-bezier(.6, 0, 1, .7)' }, { transform: 'rotate(-4deg)', offset: .75 }, { transform: 'rotate(2deg)', offset: .84 }, { transform: 'rotate(-.8deg)', offset: .92 }, { transform: 'none' }], 2150);
  for (let i = 0; i < 9; i++) puff(left + over + wide * (i % 2 ? .82 : .25) + (i % 3) * 8, floor + 2, wide * (.1 + (i % 3) * .035), wide * (.12 + (i * 7 % 5) * .07), -wide * (.05 + (i * 3 % 4) * .06), 620 + i * 60);
  for (let i = 0; i < 6; i++) puff(left + wide * .22 + (i % 3) * 12, floor, wide * (.08 + (i % 3) * .03), wide * (i % 2 ? -.2 : .16), -wide * .1, 1490 + i * 25); // the back wheel lands
  street.classList.add('fright');
  later(1500, () => street.classList.remove('fright'));
  nudge(1600, innerWidth < 900 ? 1.2 : 1.7);

  // one note sees it coming and jumps aside
  const [first, second] = [street.querySelector('.runner.first .dodge'), street.querySelector('.runner.second .dodge')];
  const jump = first.offsetWidth;
  move(first, [{ transform: `translate(${-jump * .6}px, 0)` }, { transform: `translate(${-jump * .6}px, 0) scale(1.12, .8)`, offset: .3 }, { transform: `translate(${-jump * .3}px, ${-jump * .95}px) rotate(-22deg) scale(.92, 1.1)`, offset: .5, easing: 'ease-in' }, { transform: 'translate(0, 0) rotate(10deg) scale(1.16, .8)', offset: .7 }, { transform: `translate(0, ${-jump * .1}px) rotate(-4deg) scale(.96, 1.05)`, offset: .82 }, { transform: 'none' }], 1250, 60);
  // the other one does not: it lands on the windscreen, slides, and climbs on to the roof
  const note = second.getBoundingClientRect(), box = street.getBoundingClientRect();
  const at = (x, y) => [box.left + left + wide * x - note.left - note.width / 2, box.bottom - floor - auto.offsetHeight + auto.offsetHeight * y - note.top - note.height / 2];
  const on = (x, y, turn, size) => `translate(${at(x, y)[0]}px, ${at(x, y)[1]}px) rotate(${turn}deg) scale(${size})`;
  move(second, [{ transform: on(1.24, .8, -8, '1') }, { transform: on(1.26, .86, 4, '1.2, .75'), offset: .2 }, { transform: on(1.15, .1, 60, '.9, 1.15'), offset: .31, easing: 'ease-in' }, { transform: on(1.02, .42, 24, '1.35, 1'), offset: .37 }, { transform: on(1.02, .46, 20, '1.05, 1.18'), offset: .42 }, { transform: on(.96, .56, 26, '1.1'), offset: .6 }, { transform: on(.9, .5, 14, '1.15, .8'), offset: .7, easing: 'cubic-bezier(.2, .6, .5, 1)' }, { transform: on(.72, -.42, -170, '.95, 1.1'), offset: .82, easing: 'ease-in' }, { transform: 'rotate(-360deg) scale(1.2, .75)', offset: .92 }, { transform: 'rotate(-360deg) scale(.95, 1.06)', offset: .96 }, { transform: 'rotate(-360deg)' }], 2750, 0);
  later(2900, () => { settle(); live(); });
}

/* ---------- the street after that ---------- */

const leg = (x, cls) => `<path class="leg ${cls}" d="M${x} 92V128"/>`;
const PASSERS = {
  cow: `<svg viewBox="0 0 200 140"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none"><g stroke="#fff" stroke-width="15">${leg(70, 'a')}${leg(142, 'b')}</g><g stroke-width="5">${leg(63, 'a')}${leg(77, 'a')}${leg(135, 'b')}${leg(149, 'b')}</g><path class="tail" d="M168 52Q190 60 182 92"/><path d="M52 46Q54 36 70 38 84 20 98 36H150Q172 38 170 66 170 98 148 98H72Q50 98 52 46Z" fill="#fff"/><path d="M104 38Q100 64 122 66 144 62 138 37Z" fill="#c98a4b" stroke-width="4"/><g class="nod"><path d="M44 26Q34 18 38 6M60 24Q68 14 62 4"/><path d="M32 34L16 28 26 44M66 32L82 28 72 42" fill="#ffb3cf" stroke-width="5"/><path d="M30 32Q48 18 68 32L62 62Q60 74 46 74 34 74 34 62Z" fill="#fff"/><path d="M33 60Q46 52 62 60 62 74 47 75 33 74 33 60Z" fill="#ffb3cf" stroke-width="5"/><circle cx="41" cy="42" r="3.500" fill="${K}" stroke="none"/><circle cx="58" cy="42" r="3.500" fill="${K}" stroke="none"/><path d="M42 20Q50 28 58 19" stroke="#ff8a00" stroke-width="9"/></g></g></svg>`,
  cycle: `<svg viewBox="0 0 180 170"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none"><g class="wheel"><circle cx="42" cy="132" r="29" stroke="#fff3d6" stroke-width="13"/><circle cx="42" cy="132" r="29"/><path d="M42 105V159M15 132H69" stroke-width="3" stroke="#fff3d6"/></g><g class="wheel"><circle cx="138" cy="132" r="29" stroke="#fff3d6" stroke-width="13"/><circle cx="138" cy="132" r="29"/><path d="M138 105V159M111 132H165" stroke-width="3" stroke="#fff3d6"/></g><path d="M42 132L66 88H120L90 132ZM66 88L90 132M138 132L118 74 104 70" stroke="#ff5a36"/><path d="M54 84H78" stroke-width="9"/><path d="M68 80L96 104 88 132" stroke-width="15"/><path d="M68 80L96 104 88 132" stroke="#8fe0ff" stroke-width="7"/><path d="M58 82Q58 42 84 40 98 44 90 82Z" fill="#17a673"/><path d="M86 54L112 72" stroke-width="8"/><circle cx="86" cy="24" r="16" fill="#a5603a"/><path d="M68 22Q68 4 88 5 104 7 103 20Z" fill="#dd1f67"/><circle cx="92" cy="25" r="2.500" fill="${K}" stroke="none"/></g></svg>`,
  kite: `<svg viewBox="0 0 90 150"><g stroke="${K}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" fill="none"><path class="tail" d="M45 82Q30 96 45 110T45 142"/><path d="M45 6L82 44 45 82 8 44Z" fill="#dd1f67"/><path d="M45 6L82 44H8Z" fill="#ffc21a"/><path d="M45 6V82M8 44H82" stroke-width="3"/></g></svg>`,
};
function pass(kind) {
  const walker = document.createElement('div');
  walker.className = `passer ${kind}`;
  walker.innerHTML = PASSERS[kind];
  if (kind === 'cow') street.append(walker); else street.querySelector('.world').after(walker); // the cow walks in front of everyone
  const far = street.clientWidth + walker.offsetWidth * 1.2, own = walker.offsetWidth * 1.2;
  const go = (from, to, duration, stops = []) => walker.animate([{ transform: `translate(${from}px, 0)` }, ...stops, { transform: `translate(${to}px, 0)` }], { duration });
  const auto = street.querySelector('.auto'), ahead = auto.offsetLeft + auto.offsetWidth * .72;
  const moving = kind === 'cow' // it stops right in front of the auto, because it can
    ? go(far, -own, 14000, [{ transform: `translate(${ahead}px, 0)`, offset: .3 }, { transform: `translate(${ahead}px, 0)`, offset: .5 }])
    : kind === 'cycle' ? go(-own, far, 5200)
      : go(far, far * .35, 14000, [{ transform: `translate(${far * .8}px, 14px) rotate(10deg)`, offset: .25 }, { transform: `translate(${far * .66}px, -6px) rotate(-8deg)`, offset: .5 }, { transform: `translate(${far * .5}px, 10px) rotate(8deg)`, offset: .75 }]);
  if (kind === 'cow') { setTimeout(() => walker.classList.add('waits'), 4200); setTimeout(() => { hop(auto); honk(); }, 5600); setTimeout(() => walker.classList.remove('waits'), 7000); }
  moving.finished.then(() => walker.remove(), () => walker.remove());
}
// A note ducks out of sight, and looks round the edge to see whether the auto is still there.
function peek() {
  const note = street.querySelector('.runner.first .dodge');
  const out = note.offsetWidth + 40;
  note.animate([{ transform: 'none' }, { transform: 'translateX(-8px) scale(1.06, .94)', offset: .05 }, { transform: `translateX(${out}px) rotate(12deg)`, offset: .15 }, { transform: `translateX(${out}px) rotate(-14deg)`, offset: .42, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { transform: `translateX(${out * .55}px) rotate(-14deg)`, offset: .52 }, { transform: `translateX(${out * .55}px) rotate(-12deg)`, offset: .72 }, { transform: `translateX(${out * .62}px) rotate(-12deg)`, offset: .78, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { transform: 'translateX(-10px) rotate(4deg)', offset: .93 }, { transform: 'none' }], { duration: 4200 });
}
const PLAY = ['cycle', 'peek', 'cow', 'hop', 'kite', 'peek'];
let act = 0;
function live(wait = 900) {
  clearTimeout(life);
  life = setTimeout(() => {
    if (still() || document.body.dataset.view !== 'about') return;
    if (!document.hidden && !street.classList.contains('asleep')) {
      const next = PLAY[act++ % PLAY.length];
      if (next === 'peek') peek(); else if (next === 'hop') hop(street.querySelector('.auto')); else pass(next);
    }
    live(5500);
  }, wait);
}

// The whole scene once in a visit, and a short arrival after that.
export function openHome() {
  const seen = sessionStorage.getItem('arrived');
  if (scrollY > 200) return settle(), live();
  arrive(!seen);
  sessionStorage.setItem('arrived', '1');
}
