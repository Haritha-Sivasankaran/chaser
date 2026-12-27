// The small jokes on the street of the home page, one at a time. Each one holds still for a moment before and after.
import { honk } from './alive.mjs';
import { t } from './i18n.mjs';
import { AUTO, drawNote, hop, still } from './scene.mjs';

const street = document.querySelector('.hero .street');
const K = '#2a1458';
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const auto = () => street.querySelector(':scope > .auto');

/* ---------- the cow ---------- */

const HEAD = `<g class="nod"><path d="M44 26Q34 18 38 6M60 24Q68 14 62 4"/><path d="M32 34L16 28 26 44M66 32L82 28 72 42" fill="#ffb3cf" stroke-width="5"/><path d="M30 32Q48 18 68 32L63 62Q60 74 47 74 34 74 33 62Z" fill="#fff"/><g class="jaw"><path d="M34 69Q22 75 13 68" stroke="#17a673" stroke-width="5"/><path d="M31 61Q47 52 64 61 64 76 48 77 31 76 31 61Z" fill="#ffb3cf" stroke-width="5"/><path d="M42 65V67M54 65V67" stroke-width="4"/></g><g stroke-width="3.500"><circle cx="40" cy="42" r="7" fill="#fff"/><circle cx="58" cy="42" r="7" fill="#fff"/></g><g class="pupils" fill="${K}" stroke="none"><circle cx="40" cy="44" r="3.500"/><circle cx="58" cy="44" r="3.500"/></g><path class="lids" d="M33 42A7 7 0 0 1 47 42ZM51 42A7 7 0 0 1 65 42Z" fill="#ffd9e6" stroke-width="3.500"/><path d="M42 20Q50 28 58 19" stroke="#ff8a00" stroke-width="9"/></g>`;
const leg = (x, cls) => `<path class="leg ${cls}" d="M${x} 92V128"/>`;
export const COW = `<svg viewBox="0 0 200 140"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none"><g class="legs"><g stroke="#fff" stroke-width="15">${leg(70, 'a')}${leg(142, 'b')}</g><g stroke-width="5">${leg(63, 'a')}${leg(77, 'a')}${leg(135, 'b')}${leg(149, 'b')}</g></g><g class="folded"><path d="M66 92Q40 90 40 100 42 108 78 106ZM136 94Q112 94 112 102 114 109 160 106Z" fill="#fff"/></g><path class="tail" d="M168 52Q190 60 182 92"/><path d="M52 46Q54 36 70 38 84 20 98 36H150Q172 38 170 66 170 98 148 98H72Q50 98 52 46Z" fill="#fff"/><path d="M104 38Q100 64 122 66 144 62 138 37Z" fill="#c98a4b" stroke-width="4"/><rect class="neck" x="43" y="-26" width="23" height="100" fill="#fff"/><g class="up">${HEAD}</g></g></svg>`;

const say = (node, word) => {
  const bubble = Object.assign(document.createElement('b'), { className: 'peep', textContent: word });
  node.append(bubble);
  bubble.animate([{ transform: 'scale(.2) rotate(-14deg)' }, { transform: 'scale(1.25) rotate(-9deg)', offset: .12 }, { transform: 'scale(1) rotate(-6deg)', offset: .2 }, { transform: 'scale(1) rotate(-6deg)', offset: .85 }, { transform: 'scale(.4) rotate(-6deg)', opacity: 0 }], { duration: 950, easing: 'ease-out' }).finished.then(() => bubble.remove(), () => bubble.remove());
};
export function beep() { hop(auto()); honk(); say(auto(), t('soundHorn')); }

const put = (kind, html) => {
  const walker = document.createElement('div');
  walker.className = `passer ${kind}`;
  walker.innerHTML = html;
  if (kind === 'ride') street.querySelector('.world').after(walker); else street.append(walker);
  return walker;
};
export const clear = () => street.querySelectorAll('.passer').forEach((walker) => walker.remove());
const gone = (walker) => !walker.isConnected;
const slide = (walker, from, to, duration, easing = 'linear') => {
  walker.style.transform = `translateX(${to}px)`;
  return walker.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration, easing }).finished.catch(() => {});
};

export const chew = (cow, times = 2) => cow.querySelector('.jaw').animate([{ transform: 'none' }, { transform: 'translate(-5px, 3px) rotate(-5deg)' }, { transform: 'translate(0, 5px)' }, { transform: 'translate(5px, 2px) rotate(5deg)' }, { transform: 'none' }], { duration: 330, iterations: times, easing: 'ease-in-out' });
export const eye = (cow, x, y = 0) => { cow.querySelector('.pupils').style.transform = `translate(${x}px, ${y}px)`; };

// It sits in the road, exactly where the auto has to stop.
export function sitCow() {
  const cow = put('cow sits', COW);
  const at = auto().offsetLeft + auto().offsetWidth * .93;
  cow.dataset.at = at;
  cow.style.transform = `translateX(${at}px)`;
  eye(cow, -2.5);
  return cow;
}
// Chews twice. Looks at you. Is beeped at. Gets up, pushes the button with its nose, and goes for a walk.
export async function cowGag(cow, button, nudge) {
  chew(cow);
  await wait(700);
  if (gone(cow)) return;
  eye(cow, 0, 1); // straight at the person watching
  await wait(620);
  if (gone(cow)) return;
  beep();
  await wait(420);
  if (gone(cow)) return;
  eye(cow, -2.5);
  await wait(300);
  if (gone(cow)) return;
  cow.classList.replace('sits', 'waits');
  cow.firstChild.animate([{ transform: 'translateY(20%) scale(1.06, .9)' }, { transform: 'translateY(-6%) scale(.96, 1.06)', offset: .6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  await wait(430);
  let at = +cow.dataset.at;
  const box = button.getBoundingClientRect(), left = street.getBoundingClientRect().left, size = cow.offsetWidth / 200, nose = 48 * size;
  const under = Math.min(at, box.right - left - nose - 70);
  if (under < at - 4) {
    cow.classList.remove('waits');
    await slide(cow, at, under, (at - under) * 2.8, 'ease-in-out');
    at = under;
    cow.classList.add('waits');
  }
  if (gone(cow)) return;
  // the neck is as long as the joke needs it to be
  const far = Math.max(0, (cow.firstChild.getBoundingClientRect().top + 14 * size - box.bottom) / size);
  street.classList.add('reaching');
  const long = 900, rise = [{ transform: 'none' }, { transform: 'translateY(6px)', offset: .12, easing: 'cubic-bezier(.3, 0, .2, 1)' }, { transform: `translateY(${-far}px)`, offset: .5 }, { transform: `translateY(${-far}px)`, offset: .64, easing: 'cubic-bezier(.5, 0, .3, 1)' }, { transform: 'none' }];
  const tall = (far + 6) / 100;
  cow.querySelector('.up').animate(rise, { duration: long });
  cow.querySelector('.neck').animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(0)', offset: .12, easing: 'cubic-bezier(.3, 0, .2, 1)' }, { transform: `scaleY(${tall})`, offset: .5 }, { transform: `scaleY(${tall})`, offset: .64, easing: 'cubic-bezier(.5, 0, .3, 1)' }, { transform: 'scaleY(0)' }], { duration: long });
  setTimeout(() => { if (!gone(cow)) nudge(); }, long * .47);
  await wait(long + 350);
  street.classList.remove('reaching');
  if (gone(cow)) return;
  await stroll(cow, at);
}
async function stroll(cow, at) {
  cow.classList.remove('waits');
  const end = -cow.offsetWidth * 1.2;
  await slide(cow, at, end, (at - end) * 11);
  cow.remove();
}

/* ---------- a friend pulls up ---------- */

// The friend drives past, notices, and backs up beside you as if that was the plan all along.
export async function pullUp(box) {
  const [ours, theirs] = box.children;
  ours.innerHTML = AUTO;
  theirs.innerHTML = AUTO.replaceAll('#17a673', '#dd1f67').replaceAll('#0e8a5e', '#a5124a'); // same auto, another colour
  if (still()) return;
  const roll = (ms, turns, delay = 0) => theirs.querySelectorAll('.wheel').forEach((wheel) => wheel.animate({ transform: ['none', `rotate(${turns * 360}deg)`] }, { duration: ms, delay, easing: 'ease-out' }));
  const far = box.offsetWidth;
  roll(900, 3);
  await theirs.animate([{ transform: `translateX(${-far}px)` }, { transform: 'translateX(84px) rotate(5deg)', offset: .82 }, { transform: 'translateX(78px)' }], { duration: 900, easing: 'cubic-bezier(.2, .6, .4, 1)', fill: 'both' }).finished.catch(() => {});
  await wait(420);
  roll(800, -1);
  await theirs.animate([{ transform: 'translateX(78px)' }, { transform: 'translateX(-4px) rotate(-2deg)', offset: .85 }, { transform: 'none' }], { duration: 800, easing: 'ease-in-out', fill: 'both' }).finished.catch(() => {});
  if (box.isConnected && theirs.offsetParent) beep(theirs);
}
export function setOff(box) {
  if (still()) return;
  [...box.children].forEach((auto, i) => auto.animate([{ transform: 'none' }, { transform: 'translateX(-12px) rotate(-3deg)', offset: .25 }, { transform: `translateX(${box.offsetWidth}px)` }], { duration: 700, delay: i * 90, easing: 'ease-in' }));
}

/* ---------- the sign on the back ---------- */

// Autos carry a painted line on the back. This one has a different line on each visit.
const REAR = `<svg viewBox="0 0 220 210" aria-hidden="true"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"><path d="M40 186V206H62V186ZM158 186V206H180V186Z" fill="${K}"/><path d="M22 92Q24 22 62 12H158Q196 22 198 92V184H22Z" fill="#17a673"/><path d="M36 82Q38 34 68 26H152Q182 34 184 82Z" fill="#fff"/><path d="M70 40H150V72H70Z" fill="${K}"/><path d="M22 108H198V156H22Z" fill="#ffc21a"/><path d="M12 184H208" stroke-width="10"/></g><g stroke="${K}" stroke-width="4"><circle cx="40" cy="170" r="8" fill="#dd1f67"/><circle cx="180" cy="170" r="8" fill="#dd1f67"/><path d="M84 162H136V180H84Z" fill="#fff"/><path d="M22 96L36 84 50 96 64 84 78 96 92 84 106 96 120 84 134 96 148 84 162 96 176 84 190 96" fill="none" stroke="#dd1f67"/></g></svg>`;
const LINES = 3;
let line = -1;
export function paintSign(box) {
  if (line < 0) {
    line = (Number(sessionStorage.getItem('sign') ?? Math.floor(Math.random() * LINES)) + 1) % LINES;
    sessionStorage.setItem('sign', line);
  }
  box.innerHTML = REAR;
  box.append(Object.assign(document.createElement('p'), { textContent: [t('signOne'), t('signTwo'), t('signThree')][line] }));
}

/* ---------- the others ---------- */

const CYCLE = `<svg viewBox="0 0 180 170"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none"><g class="wheel"><circle cx="42" cy="132" r="29" stroke="#fff3d6" stroke-width="13"/><circle cx="42" cy="132" r="29"/><path d="M42 105V159M15 132H69" stroke-width="3" stroke="#fff3d6"/></g><g class="wheel"><circle cx="138" cy="132" r="29" stroke="#fff3d6" stroke-width="13"/><circle cx="138" cy="132" r="29"/><path d="M138 105V159M111 132H165" stroke-width="3" stroke="#fff3d6"/></g><path d="M42 132L66 88H120L90 132ZM66 88L90 132M138 132L118 74 104 70" stroke="#ff5a36"/><path d="M54 84H78" stroke-width="9"/><path d="M68 80L96 104 88 132" stroke-width="15"/><path d="M68 80L96 104 88 132" stroke="#8fe0ff" stroke-width="7"/><path d="M58 82Q58 42 84 40 98 44 90 82Z" fill="#17a673"/><path d="M86 54L112 72" stroke-width="8"/><circle cx="86" cy="24" r="16" fill="#a5603a"/><path d="M68 22Q68 4 88 5 104 7 103 20Z" fill="#dd1f67"/><circle cx="92" cy="25" r="2.500" fill="${K}" stroke="none"/></g></svg>`;
const KITE = `<svg viewBox="0 0 90 150"><g stroke="${K}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="M45 82Q30 96 45 110T45 142"/><path d="M45 6L82 44 45 82 8 44Z" fill="#dd1f67"/><path d="M45 6L82 44H8Z" fill="#ffc21a"/><path d="M45 6V82M8 44H82" stroke-width="3"/></g></svg>`;
const POST = `<svg viewBox="0 0 60 260"><g stroke="${K}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><g stroke="#fff3d6" stroke-width="13"><path d="M26 252V40H34V252ZM18 252H42"/></g><path d="M26 252V40H34V252Z" fill="#8f78cf"/><path d="M18 252H42" stroke-width="8"/><path d="M12 40Q30 0 48 40Z" fill="#ffc21a"/></g></svg>`;
const note = (words, colour) => { const box = document.createElement('div'); box.className = 'somebody'; box.append(drawNote(t(words), { colour })); return box; };

const wide = () => street.clientWidth;
const first = () => street.querySelector('.runner.first .dodge');

const ACTS = {
  async cycle() {
    const walker = put('cycle', CYCLE);
    await slide(walker, -walker.offsetWidth * 1.2, wide() + 20, 5200);
    walker.remove();
  },
  // The cow comes back, stops in front of the auto because it can, and is beeped at again.
  async cow() {
    const cow = put('cow', COW), at = auto().offsetLeft + auto().offsetWidth * .8;
    await slide(cow, wide() + 20, at, (wide() + 20 - at) * 9);
    cow.classList.add('waits');
    eye(cow, 0, 1);
    await wait(900);
    chew(cow, 1);
    await wait(600);
    beep();
    await wait(1100);
    if (!gone(cow)) await stroll(cow, at);
  },
  // ... or as a passenger.
  async ride() {
    const walker = put('ride', AUTO + `<svg class="guest" viewBox="0 0 100 90"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none">${HEAD}</g></svg>`);
    const own = walker.offsetWidth * 1.2, end = wide() + 20, slow = wide() * .3;
    walker.style.transform = `translateX(${end}px)`;
    setTimeout(() => { if (!gone(walker)) chew(walker, 2); }, 1500);
    await walker.animate([{ transform: `translateX(${-own}px)`, easing: 'ease-out' }, { transform: `translateX(${slow}px)`, offset: .28, easing: 'linear' }, { transform: `translateX(${slow + wide() * .12}px)`, offset: .62, easing: 'ease-in' }, { transform: `translateX(${end}px)` }], { duration: 5600 }).finished.catch(() => {});
    walker.remove();
  },
  // A note in a false moustache goes past on tiptoe, until the auto looks.
  async sneak() {
    const walker = put('sneak', '');
    walker.append(note('quickClean', '#a8e6cd'));
    walker.querySelector('svg').insertAdjacentHTML('beforeend', `<path class="tache" d="M119 116Q100 102 80 120 98 130 119 120 140 130 158 116 138 100 119 116Z" fill="${K}"/>`);
    const steps = 6, from = wide() + 10, to = auto().offsetLeft + auto().offsetWidth * 1.02;
    const x = (i) => from + (to - from) * i / steps;
    for (let i = 0; i < steps; i++) {
      walker.style.transform = `translateX(${x(i + 1)}px)`;
      walker.animate([{ transform: `translateX(${x(i)}px) rotate(0)` }, { transform: `translate(${(x(i) + x(i + 1)) / 2}px, -14%) rotate(${i % 2 ? 7 : -7}deg)` }, { transform: `translateX(${x(i + 1)}px)` }], { duration: 300, easing: 'ease-in-out' });
      await wait(540);
      if (gone(walker)) return;
    }
    beep();
    await wait(700); // nobody moves
    walker.querySelector('.tache').animate([{ transform: 'none' }, { transform: 'translate(4px, 10px) rotate(14deg)', offset: .3 }, { transform: 'translate(10px, 90px) rotate(70deg)', opacity: 0 }], { duration: 520, easing: 'ease-in', fill: 'forwards' });
    await wait(620);
    if (gone(walker)) return;
    walker.classList.add('runs');
    await walker.animate([{ transform: `translateX(${to}px)` }, { transform: `translateX(${to - 12}px) scale(1.15, .8)`, offset: .25, easing: 'ease-in' }, { transform: `translateX(${from}px) rotate(14deg)` }], { duration: 850, fill: 'forwards' }).finished.catch(() => {});
    walker.remove();
  },
  // A note hides behind a lamp post that is much too thin.
  async post() {
    const post = put('post', POST), node = first(), home = street.querySelector('.runner.first');
    const at = home.offsetLeft + home.offsetWidth / 2 - post.offsetWidth / 2 - 6;
    post.style.left = `${at}px`;
    post.firstChild.animate([{ transform: 'scaleY(0)' }, { transform: 'scale(.8, 1.12)', offset: .6 }, { transform: 'scale(1.1, .95)', offset: .8 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
    await wait(700);
    if (gone(post)) return;
    beep();
    const thin = 'scale(.8, 1.08)';
    node.animate([{ transform: 'none' }, { transform: 'translateY(-26px) rotate(-10deg)', offset: .06 }, { transform: thin, offset: .12 }, { transform: thin, offset: .5 }, { transform: `translateX(16px) rotate(9deg)`, offset: .56 }, { transform: 'translateX(16px) rotate(9deg)', offset: .7 }, { transform: thin, offset: .75 }, { transform: thin, offset: .92 }, { transform: 'none' }], { duration: 4300 });
    await wait(4400);
    await post.firstChild.animate([{ transform: 'none' }, { transform: 'scaleY(0)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
    post.remove();
  },
  // The kite has caught somebody. They wave goodbye.
  async kite() {
    const walker = put('kite', KITE);
    walker.append(note('quickReply', '#ffb3cf'));
    const from = wide() + 10, end = -walker.offsetWidth * 3;
    // over the sun and away on a wide screen, where the buttons are on the left
    if (wide() >= 900) await walker.animate([{ transform: `translate(${from}px, 0) rotate(6deg)` }, { transform: `translate(${from * .9}px, -60px) rotate(-8deg)`, offset: .25 }, { transform: `translate(${from * .78}px, -150px) rotate(7deg)`, offset: .5 }, { transform: `translate(${from * .7}px, -300px) rotate(-7deg)`, offset: .75 }, { transform: `translate(${from * .62}px, ${-innerHeight}px) rotate(5deg)` }], { duration: 9500 }).finished.catch(() => {});
    else await walker.animate([{ transform: `translate(${from}px, 20px) rotate(6deg)` }, { transform: `translate(${from * .72}px, -8px) rotate(-8deg)`, offset: .26 }, { transform: `translate(${from * .46}px, 6px) rotate(6deg)`, offset: .52 }, { transform: `translate(${from * .2}px, -22px) rotate(-9deg)`, offset: .78 }, { transform: `translate(${end}px, -50px) rotate(4deg)` }], { duration: 9500 }).finished.catch(() => {});
    walker.remove();
  },
  // A note ducks out of sight, and looks round the edge to see whether the auto is still there.
  async peek() {
    const node = first(), out = node.offsetWidth + 40;
    await node.animate([{ transform: 'none' }, { transform: 'translateX(-8px) scale(1.06, .94)', offset: .05 }, { transform: `translateX(${out}px) rotate(12deg)`, offset: .15 }, { transform: `translateX(${out}px) rotate(-14deg)`, offset: .42, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { transform: `translateX(${out * .55}px) rotate(-14deg)`, offset: .52 }, { transform: `translateX(${out * .55}px) rotate(-12deg)`, offset: .72 }, { transform: `translateX(${out * .62}px) rotate(-12deg)`, offset: .78, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { transform: 'translateX(-10px) rotate(4deg)', offset: .93 }, { transform: 'none' }], { duration: 4200 }).finished.catch(() => {});
  },
};

// Every joke once in a new order, and never the same one twice running.
let bag = [], last = '';
export function nextJoke() {
  if ('gentle' in document.body.dataset) return Promise.resolve(); // not after someone has told us something sad
  if (!bag.length) {
    bag = Object.keys(ACTS).sort(() => Math.random() - .5);
    if (bag[0] === last) bag.push(bag.shift());
  }
  last = bag.shift();
  return ACTS[last]();
}
export const play = (name) => ACTS[name]();

// Tapping someone gets an answer.
street.addEventListener('click', (e) => {
  const who = e.target.closest('.passer');
  if (!who || still()) return;
  if (who.matches('.cow, .ride')) {
    chew(who, 1);
    say(who, t('soundCow'));
  } else {
    who.firstChild.animate([{ transform: 'none' }, { transform: 'translateY(-22%) rotate(190deg)', offset: .5 }, { transform: 'rotate(360deg)' }], { duration: 620, easing: 'ease-in-out' });
  }
});
