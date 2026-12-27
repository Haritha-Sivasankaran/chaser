// The drawings: an auto-rickshaw that chases running notes down a road of kilometre stones.
// They repeat what the words on the page already say, so screen readers skip them.

const K = '#2a1458';
const wheel = (x) => `<g class="wheel"><circle cx="${x}" cy="190" r="29" fill="${K}"/><circle cx="${x}" cy="190" r="26" fill="none" stroke="#fff3d6" stroke-width="5"/><path d="M${x} 168V212M${x - 22} 190H${x + 22}" stroke="#ffc21a" stroke-width="4"/><circle cx="${x}" cy="190" r="10" fill="#ffc21a" stroke="none"/></g>`;

const drawn = (wheels) => `<svg class="body" viewBox="0 0 330 235" aria-hidden="true"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
<path d="M42 172V84Q44 28 104 24H206Q238 24 252 62L272 118H298Q314 122 314 146V176H42Z" fill="#17a673"/><path d="M36 82Q42 18 104 16H208Q240 18 254 60L258 74H36Z" fill="#fff"/><path d="M70 84H150V128H70Z" fill="${K}"/><path d="M170 84H240L254 122H214V170H170Z" fill="#fff3d6"/><path d="M226 84H246L262 122H232Z" fill="#8fe0ff"/><path d="M42 140H168" stroke="#ffc21a" stroke-width="9"/>
<use class="driver" href="#face" x="150" y="52" width="80" height="80"/><path d="M172 170V124Q174 106 192 106 208 108 210 126L232 134" style="fill:var(--shirt)"/><path d="M170 146H216V172H170Z" fill="#dd1f67"/><path d="M228 132L240 118" stroke-width="7"/><circle cx="306" cy="136" r="8" fill="#fff3d6"/><path d="M50 172H312" stroke-width="8"/>
<g stroke-width="3"><circle cx="66" cy="156" r="7" fill="#dd1f67"/><circle cx="90" cy="156" r="7" fill="#ffc21a"/><circle cx="114" cy="156" r="7" fill="#ff5a36"/><circle cx="138" cy="156" r="7" fill="#ffc21a"/></g>${wheels}</g></svg>`;
// One picture, for the card of the week.
export const PICTURE = drawn(wheel(96) + wheel(272));
// In parts, for the page: the wheels, the body and the smoke move without the drawing being made again.
const loose = (x) => `<span class="wheel" style="left:${((x - 32) / 3.3).toFixed(2)}%"><svg viewBox="${x - 32} 158 64 64">${wheel(x).replace(' class="wheel"', ` stroke="${K}"`)}</svg></span>`;
export const AUTO = `<span class="puffs"><i></i><i></i><i></i></span><span class="car">${drawn('')}${loose(96)}${loose(272)}</span>`;

// The world the auto drives through: clouds, a far and a near row of houses, and the road, each at its own speed.
export const WORLD = '<div class="world" aria-hidden="true"><div class="sky"><i></i><i></i></div><div class="city far"></div><div class="city"></div><div class="road"></div></div>';

// All worlds share one clock, so a scene that is drawn again carries on from where it was.
let ahead = 0;
const ROLLING = ['roll', 'dash', 'spin', 'puff', 'float'];
const rolling = (root) => root.getAnimations({ subtree: true }).filter((a) => ROLLING.includes(a.animationName));
export function keepUp(root) {
  rolling(root).forEach((a) => (a.currentTime = document.timeline.currentTime + ahead + 1e5));
}
const FAST = 3;
export function rush(root, time = 1200) {
  if (still()) return;
  const moving = rolling(root).filter((a) => a.playbackRate === 1);
  if (!moving.length) return;
  moving.forEach((a) => a.updatePlaybackRate(FAST));
  ahead += time * (FAST - 1);
  setTimeout(() => moving.forEach((a) => a.updatePlaybackRate(1)), time);
}
export function hop(auto) {
  if (still()) return;
  auto.querySelector('.car').animate([{ transform: 'none' }, { transform: 'translateY(-16%) rotate(-5deg)', offset: .35 }, { transform: 'translateY(0) rotate(1deg)', offset: .75 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
}

// A scene that is off the screen stops moving.
const watcher = globalThis.IntersectionObserver && new IntersectionObserver((list) => list.forEach(({ target, isIntersecting }) => target.classList.toggle('asleep', !isIntersecting)));
export const watch = (node) => { watcher.observe(node); return node; };

let pen;
const wide = (text) => { pen ??= document.createElement('canvas').getContext('2d'); pen.font = '800 23px "Baloo 2", "Baloo Thambi 2", "Baloo Chettan 2", "Baloo Tammudu 2", "Baloo Tamma 2", "Baloo Da 2", "Baloo Bhai 2", "Baloo Paaji 2", "Nirmala UI"'; return pen.measureText(text).width; };

// Up to two lines, split where they are most even, and small enough to stay on the paper.
export function fitLines(text, width = wide) {
  const words = text.split(' ');
  const splits = words.map((_, i) => [words.slice(0, i).join(' '), words.slice(i).join(' ')].filter(Boolean));
  const longest = (lines) => Math.max(...lines.map(width));
  const lines = splits.sort((a, b) => longest(a) - longest(b))[0];
  return { lines, size: Math.min(23, 23 * 124 / longest(lines)) };
}

export function drawNote(text, { colour = '#fff', legs = true } = {}) {
  const { lines, size } = fitLines(text);
  const box = document.createElement('div');
  box.innerHTML = `<svg viewBox="0 0 230 210" aria-hidden="true"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
${legs ? ['stroke="#fff3d6" stroke-width="15"', ''].map((halo) => `<path ${halo} d="M88 150L64 178 36 170M136 150L160 172 150 200" fill="none"/>`).join('') : ''}<path d="M40 84L14 70M190 86L214 62" fill="none"/><path d="M44 26L186 14 194 142 50 154Z" fill="${colour}"/></g>
<g fill="${K}"><g class="open"><circle cx="92" cy="106" r="5"/><circle cx="142" cy="102" r="5"/></g><g class="swirl" fill="none" stroke="${K}" stroke-width="3.500" stroke-linecap="round"><path d="M92 106q4-4 6 1t-6 7-11-7 11-12 15 9"/><path d="M142 102q4-4 6 1t-6 7-11-7 11-12 15 9"/></g><ellipse cx="119" cy="126" rx="9" ry="8"/></g><g class="writing" fill="${K}" text-anchor="middle" transform="rotate(-4 119 62)"></g></svg>`;
  const writing = box.querySelector('.writing');
  lines.forEach((line, i) => {
    const words = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    words.setAttribute('x', 119);
    words.setAttribute('y', (lines.length > 1 ? 56 : 68) + i * 25);
    words.setAttribute('font-size', size);
    words.textContent = line;
    writing.append(words);
  });
  return box.firstChild;
}

function part(className, html = '') {
  const node = document.createElement('div');
  node.className = className;
  node.innerHTML = html;
  return node;
}

// The stones nearest to the next step. A long task shows a few of them at a time.
export function nearStones(done, most) {
  const next = done.indexOf(false) < 0 ? done.length : done.indexOf(false);
  const first = Math.max(0, Math.min(next - 1, done.length - most));
  return done.slice(first, first + most).map((isDone, i) => ({ number: first + i + 1, kind: isDone ? 'passed' : first + i === next ? 'next' : 'ahead' }));
}

const phone = () => matchMedia('(max-width: 899px)');
export const onResize = (run) => phone().addEventListener('change', run);

// A street with one stone for each step along the kerb, and the auto as far along as the work is.
export function street(steps = []) {
  const whole = watch(part('street', WORLD));
  whole.setAttribute('aria-hidden', 'true');
  const auto = part('auto', AUTO);
  auto.dataset.key = 'auto';
  const stones = nearStones(steps.map((s) => !!s.done), phone().matches ? 4 : 6).map(({ number, kind }) => {
    const stone = part(`stone ${kind}`);
    stone.textContent = number;
    if (kind === 'passed') stone.append(part('stamp', '<svg class="icon"><use href="#i-check"/></svg>'));
    stone.dataset.key = number;
    return stone;
  });
  const at = stones.findIndex((s) => !s.classList.contains('passed'));
  whole.style.setProperty('--far', !stones.length ? .4 : at < 0 ? 1 : at / stones.length);
  const kerb = part('kerb');
  kerb.append(...stones);
  if (stones.length) whole.classList.add('stops');
  whole.append(auto, kerb);
  return whole;
}

export const still = () => document.documentElement.dataset.motion === 'off';
export const places = (root) => new Map([...root.querySelectorAll('[data-key]')].map((node) => [node.dataset.key, node.getBoundingClientRect().left]));

// Drives the auto, and slides the stones, from where they were to where they are now.
const DRIVE = 700; // milliseconds
export function drive(before, root, passed = new Set()) {
  if (still()) return;
  for (const node of root.querySelectorAll('[data-key]')) {
    const by = (before.get(node.dataset.key) ?? node.getBoundingClientRect().left) - node.getBoundingClientRect().left;
    if (Math.abs(by) < 2) continue;
    const frames = node.dataset.key === 'auto'
      ? [{ transform: `translate(${by}px, 0)` }, { transform: `translate(${by * .45}px, -8px)`, offset: .45 }, { transform: 'translate(0, 0)', offset: .85 }, { transform: 'translate(0, -4px)', offset: .92 }, { transform: 'none' }]
      : [{ transform: `translate(${by}px, 0)` }, { transform: 'none' }];
    node.animate(frames, { duration: DRIVE, easing: 'ease-in-out' });
  }
  // the stone that has just been passed gets its stamp, and the next step slides up
  root.querySelectorAll('.stone.passed').forEach((stone) => {
    if (!passed.has(stone.dataset.key)) stone.querySelector('.stamp').animate([{ opacity: 0, transform: 'scale(2.2) rotate(-25deg)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3, 1.4, .6, 1)' });
  });
  if (before.size) rush(root);
  if (before.size) root.querySelector('.now')?.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .8, .3, 1)' });
}

// A new task is a note that tries to run, and is caught.
export function catchNote(whole, title) {
  const auto = whole?.querySelector('.auto');
  if (!auto || still()) return;
  const note = part('flying');
  note.append(drawNote(title));
  whole.append(note);
  const from = whole.clientWidth - note.offsetWidth * .6, to = auto.offsetLeft + auto.offsetWidth * .3, up = auto.offsetHeight * .75;
  const at = (x, y, turn, size = 1) => `translate(${x}px, ${-y}px) rotate(${turn}deg) scale(${size})`;
  note.animate([{ transform: at(from + 160, 0, 8) }, { transform: at(from - 20, 10, -6), offset: .25 }, { transform: at(from - 10, 0, 6), offset: .4 }, { transform: at(from - 40, 14, -8), offset: .52, easing: 'cubic-bezier(.3, 0, .6, 1)' },
    { transform: at((from + to) / 2, up * 1.7, -120, .85), offset: .78 }, { transform: at(to, up * .7, -200, .3), opacity: 1, offset: .97 }, { transform: at(to, up * .6, -200, .2), opacity: 0 }],
  { duration: 1900, fill: 'both' }).finished.then(() => { note.remove(); hop(auto); }, () => note.remove());
  rush(whole, 1900);
}

// The end of a task, for two seconds: the stamp comes down in the middle of the screen, marigold petals fall, and
// the stamp goes to its place on the page. Nothing here can be pressed, so the buttons under it always work; a tap ends it.
export function finale(stamp, home) {
  if (still() || !home) return;
  const show = part('finale');
  show.setAttribute('aria-hidden', 'true');
  const big = part('slam', stamp);
  show.append(big);
  document.body.append(show);
  document.body.classList.add('finishing');
  const colours = ['#ff8a00', '#ffc21a', '#ff5a36', '#ffd95c'];
  for (let i = 0; i < 34; i++) {
    const petal = part('petal');
    petal.style.background = colours[i % 4];
    petal.style.left = `${(i * 61) % 100}%`;
    show.append(petal);
    const sway = 30 + (i * 23) % 60, side = i % 2 ? 1 : -1, size = .7 + (i * 7) % 10 / 12;
    petal.animate([{ transform: `translate(0, -8vh) scale(${size})` }, { transform: `translate(${side * sway}px, 35vh) rotate(${side * 160}deg) scale(${size})`, offset: .35 }, { transform: `translate(${-side * sway}px, 72vh) rotate(${side * 330}deg) scale(${size})`, offset: .7 }, { transform: `translate(${side * sway / 2}px, 112vh) rotate(${side * 520}deg) scale(${size})` }],
      { duration: 1500 + (i * 97) % 500, delay: 450 + (i * 41) % 500, fill: 'both' });
  }
  const from = big.getBoundingClientRect(), to = home.getBoundingClientRect();
  const placed = `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})`;
  big.animate([{ opacity: 0, transform: 'scale(3.2) rotate(-24deg)', easing: 'cubic-bezier(.6, 0, 1, .6)' }, { opacity: 1, transform: 'scale(.94) rotate(-8deg)', offset: .16 }, { transform: 'scale(1.04) rotate(-8deg)', offset: .22 }, { transform: 'scale(1) rotate(-8deg)', offset: .62, easing: 'cubic-bezier(.5, 0, .3, 1)' }, { transform: placed }],
    { duration: 1350, delay: 420, fill: 'both' });
  const end = () => {
    clearTimeout(timer);
    clearTimeout(settled);
    removeEventListener('pointerdown', end);
    removeEventListener('hashchange', end);
    show.remove();
    document.body.classList.remove('finishing');
  };
  const settled = setTimeout(() => document.body.classList.remove('finishing'), 1700);
  const timer = setTimeout(end, 2600);
  addEventListener('pointerdown', end);
  addEventListener('hashchange', end);
}
