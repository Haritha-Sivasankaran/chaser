// The opening scene of the home page. The auto comes in fast and brakes hard, because a cow is sitting in the road.
// The wiper deals with a note. The cow takes its time. After that the street stays alive, one joke at a time.
// The buttons work from the first frame, and a tap ends the scene.
import { clear, cowGag, nextJoke, paintSign, sitCow } from './jokes.mjs';
import { still } from './scene.mjs';

const $ = (what) => document.querySelector(what);
const hero = $('.hero'), street = $('.hero .street');
// Lunch on the roof, and a wiper. Only this auto has them.
const load = () => $('.tiffin') || $('.hero .auto .car').insertAdjacentHTML('beforeend', '<svg class="tiffin" viewBox="0 0 44 56"><g stroke="#2a1458" stroke-width="5" stroke-linejoin="round"><path d="M10 14Q10 4 22 4T34 14" fill="none"/><path d="M7 14H37V52H7Z" fill="#d7dcec"/><path d="M7 26H37M7 39H37"/></g></svg><i class="wiper"></i>');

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

const skip = () => { settle(true); live(3000); };
function settle(tapped) {
  if (tapped) clear();
  ended = true;
  timers.forEach(clearTimeout);
  timers = [];
  playing.forEach((a) => { try { a.finish(); } catch {} });
  if (tapped) street.querySelector('.dizzy')?.classList.remove('dizzy');
  playing = [];
  removeEventListener('pointerdown', settle, true);
  street.classList.add('parked');
}

export function arrive(whole) {
  settle();
  clearTimeout(life);
  clear();
  street.classList.remove('reaching');
  if (still()) return;
  ended = false;
  addEventListener('pointerdown', skip, true);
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

  // what was on board keeps going: the lunch slides along the roof, the driver goes up through it
  const lunch = car.querySelector('.tiffin'), driver = car.querySelector('.driver');
  move(lunch, [{ transform: `translateX(${-wide * .5}px)` }, { transform: `translateX(${-wide * .5}px)`, offset: .26, easing: 'cubic-bezier(.5, 0, .6, 1)' }, { transform: `translateX(${wide * .1}px) rotate(16deg)`, offset: .56 }, { transform: `translateX(${wide * .1}px) rotate(24deg)`, offset: .66 }, { transform: `translateX(${-wide * .03}px) rotate(-9deg)`, offset: .8 }, { transform: `translateX(${wide * .01}px) rotate(3deg)`, offset: .9 }, { transform: 'none' }], 2200);
  move(driver, [{ transform: 'none' }, { transform: 'none', offset: .5, easing: 'cubic-bezier(.2, .8, .4, 1)' }, { transform: 'translate(6px, -34px) rotate(8deg)', offset: .66 }, { transform: 'translate(6px, -34px) rotate(-6deg)', offset: .78, easing: 'ease-in' }, { transform: 'translateY(4px)', offset: .92 }, { transform: 'none' }], 1750);

  // one note sees it coming and jumps aside, behind the cow
  const [first, second] = [street.querySelector('.runner.first .dodge'), street.querySelector('.runner.second .dodge')];
  const jump = first.offsetWidth;
  move(first, [{ transform: `translate(${-jump * .6}px, 0)` }, { transform: `translate(${-jump * .6}px, 0) scale(1.12, .8)`, offset: .3 }, { transform: `translate(${-jump * .3}px, ${-jump * .95}px) rotate(-22deg) scale(.92, 1.1)`, offset: .5, easing: 'ease-in' }, { transform: 'translate(0, 0) rotate(10deg) scale(1.16, .8)', offset: .7 }, { transform: `translate(0, ${-jump * .1}px) rotate(-4deg) scale(.96, 1.05)`, offset: .82 }, { transform: 'none' }], 1250, 60);
  // the other one does not: it lands on the windscreen, the wiper takes it from side to side, and it staggers on to the roof
  const note = second.getBoundingClientRect(), box = street.getBoundingClientRect();
  const at = (x, y) => [box.left + left + wide * x - note.left - note.width / 2, box.bottom - floor - auto.offsetHeight + auto.offsetHeight * y - note.top - note.height / 2];
  const on = (x, y, turn, size) => `translate(${at(x, y)[0]}px, ${at(x, y)[1]}px) rotate(${turn}deg) scale(${size})`;
  const long = 3100, when = (ms) => ms / long, over1 = [.72, .2, -24, '.95, 1.05'], over2 = [.98, .34, 34, '.95, 1.05'];
  move(second, [{ transform: on(1.24, .8, -8, '1') }, { transform: on(1.26, .86, 4, '1.2, .75'), offset: when(550) }, { transform: on(1.15, .1, 60, '.9, 1.15'), offset: when(850), easing: 'ease-in' }, { transform: on(1.02, .42, 24, '1.35, 1'), offset: when(1020) }, { transform: on(1.02, .44, 20, '1.05, 1.15'), offset: when(1160) }, { transform: on(.9, .3, 10, '1'), offset: when(1480), easing: 'ease-in-out' },
    { transform: on(...over1), offset: when(1660), easing: 'ease-in-out' }, { transform: on(...over2), offset: when(1840), easing: 'ease-in-out' }, { transform: on(...over1), offset: when(2020), easing: 'ease-in-out' }, { transform: on(...over2), offset: when(2200), easing: 'ease-in-out' }, { transform: on(.86, .3, 8, '1.15, .8'), offset: when(2380), easing: 'cubic-bezier(.2, .6, .5, 1)' },
    { transform: on(.6, -.42, -170, '.95, 1.1'), offset: when(2640), easing: 'ease-in' }, { transform: 'rotate(-360deg) scale(1.2, .75)', offset: when(2840) }, { transform: 'rotate(-352deg)', offset: when(2960) }, { transform: 'rotate(-360deg)' }], long);
  move(car.querySelector('.wiper'), [{ transform: 'rotate(0)' }, { transform: 'rotate(0)', offset: .14, easing: 'ease-in-out' }, { transform: 'rotate(-48deg)', offset: .34, easing: 'ease-in-out' }, { transform: 'rotate(4deg)', offset: .54, easing: 'ease-in-out' }, { transform: 'rotate(-48deg)', offset: .74, easing: 'ease-in-out' }, { transform: 'rotate(4deg)', offset: .93 }, { transform: 'none' }], 920, 1360);
  later(1500, () => second.classList.add('dizzy'));

  const cow = sitCow(), button = hero.querySelector('.first > .main');
  later(2850, async () => { // everyone holds still, then it is the cow's turn
    const story = cowGag(cow, button, () => nudge(0, innerWidth < 900 ? 1.2 : 1.7));
    settle();
    setTimeout(() => second.classList.remove('dizzy'), 700);
    await story;
    live();
  });
}

/* ---------- the street after that ---------- */

let joking = false;
function live(wait = 900) {
  clearTimeout(life);
  life = setTimeout(() => {
    if (still() || document.body.dataset.view !== 'about') return;
    if (!joking && !document.hidden && !street.classList.contains('asleep')) {
      joking = true;
      nextJoke().catch(() => {}).then(() => { joking = false; });
    }
    live(4200);
  }, wait);
}

// The whole scene once in a visit, and a short arrival after that.
export function openHome() {
  load();
  paintSign($('.rear'));
  const seen = sessionStorage.getItem('arrived');
  if (scrollY > 200) return settle(), live();
  arrive(!seen);
  sessionStorage.setItem('arrived', '1');
}
