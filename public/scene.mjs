// The drawings: an auto-rickshaw that chases running notes down a road of kilometre stones.
// They repeat what the words on the page already say, so screen readers skip them.

const K = '#2a1458';
const wheel = (x) => `<g class="wheel"><circle cx="${x}" cy="190" r="29" fill="${K}"/><circle cx="${x}" cy="190" r="26" fill="none" stroke="#fff3d6" stroke-width="5"/><path d="M${x} 168V212M${x - 22} 190H${x + 22}" stroke="#ffc21a" stroke-width="4"/><circle cx="${x}" cy="190" r="10" fill="#ffc21a" stroke="none"/></g>`;

export const AUTO = `<svg viewBox="0 0 330 235" aria-hidden="true"><g stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
<path d="M42 172V84Q44 28 104 24H206Q238 24 252 62L272 118H298Q314 122 314 146V176H42Z" fill="#17a673"/><path d="M36 82Q42 18 104 16H208Q240 18 254 60L258 74H36Z" fill="#fff"/><path d="M70 84H150V128H70Z" fill="${K}"/><path d="M170 84H240L254 122H214V170H170Z" fill="#fff3d6"/><path d="M226 84H246L262 122H232Z" fill="#8fe0ff"/><path d="M42 140H168" stroke="#ffc21a" stroke-width="9"/>
<circle cx="190" cy="86" r="17" fill="#a5603a"/><path d="M173 82Q176 64 194 66 208 68 207 82Z" fill="${K}"/><path d="M172 170V124Q174 106 192 106 208 108 210 126L232 134" fill="#ff5a36"/><path d="M170 146H216V172H170Z" fill="#dd1f67"/><path d="M228 132L240 118" stroke-width="7"/><circle cx="306" cy="136" r="8" fill="#fff3d6"/><path d="M50 172H312" stroke-width="8"/>
<g stroke-width="3"><circle cx="66" cy="156" r="7" fill="#dd1f67"/><circle cx="90" cy="156" r="7" fill="#ffc21a"/><circle cx="114" cy="156" r="7" fill="#ff5a36"/><circle cx="138" cy="156" r="7" fill="#ffc21a"/></g>${wheel(96)}${wheel(272)}</g></svg>`;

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
<g fill="${K}"><circle cx="92" cy="106" r="5"/><circle cx="142" cy="102" r="5"/><ellipse cx="119" cy="126" rx="9" ry="8"/></g><g class="writing" fill="${K}" text-anchor="middle" transform="rotate(-4 119 62)"></g></svg>`;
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

// A street with one stone for each step, and the auto between the last finished one and the next.
export function street(steps = []) {
  const lane = part('lane');
  const auto = part('auto', AUTO);
  auto.dataset.key = 'auto';
  const stones = nearStones(steps.map((s) => !!s.done), phone().matches ? 3 : 5).map(({ number, kind }) => {
    const stone = part(`stone ${kind}`);
    stone.textContent = number;
    if (kind === 'passed') stone.append(part('stamp', '<svg class="icon"><use href="#i-check"/></svg>'));
    stone.dataset.key = number;
    return stone;
  });
  const at = stones.findIndex((s) => !s.classList.contains('passed'));
  stones.splice(at < 0 ? stones.length : at, 0, auto);
  lane.append(...stones);
  const whole = part('street');
  whole.setAttribute('aria-hidden', 'true');
  whole.append(part('city'), part('road'), lane);
  return whole;
}

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const places = (root) => new Map([...root.querySelectorAll('[data-key]')].map((node) => [node.dataset.key, node.getBoundingClientRect().left]));

// Drives the auto, and slides the stones, from where they were to where they are now.
const DRIVE = 450; // milliseconds
export function drive(before, root, passed = new Set()) {
  if (still()) return;
  for (const node of root.querySelectorAll('[data-key]')) {
    const by = (before.get(node.dataset.key) ?? node.getBoundingClientRect().left) - node.getBoundingClientRect().left;
    if (Math.abs(by) < 2) continue;
    const frames = node.dataset.key === 'auto'
      ? [{ transform: `translate(${by}px, 0)` }, { transform: `translate(${by * .45}px, -8px)`, offset: .45 }, { transform: 'translate(0, 0)', offset: .85 }, { transform: 'translate(0, -4px)', offset: .92 }, { transform: 'none' }]
      : [{ transform: `translate(${by}px, 0)` }, { transform: 'none' }];
    node.animate(frames, { duration: DRIVE, easing: 'ease-in-out' });
    node.querySelectorAll('.wheel').forEach((w) => w.animate([{ transform: 'none' }, { transform: 'rotate(360deg)' }], { duration: DRIVE, easing: 'ease-in-out' }));
  }
  // the stone that has just been passed gets its stamp, and the next step slides up
  root.querySelectorAll('.stone.passed').forEach((stone) => {
    if (!passed.has(stone.dataset.key)) stone.querySelector('.stamp').animate([{ opacity: 0, transform: 'scale(2.2) rotate(-25deg)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3, 1.4, .6, 1)' });
  });
  if (before.size) root.querySelector('.now')?.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .8, .3, 1)' });
}

// A short burst of paper bits, once.
export function burst(box) {
  if (still()) return;
  const colours = ['#ffc21a', '#dd1f67', '#8fe0ff', '#fff3d6', '#ff5a36'];
  for (let i = 0; i < 18; i++) {
    const bit = part('bit');
    bit.style.background = colours[i % colours.length];
    box.append(bit);
    const angle = Math.PI * (1.1 + .8 * (i + .5) / 18), far = 90 + (i * 37) % 90;
    const [x, y] = [Math.cos(angle) * far * 1.4, Math.sin(angle) * far];
    bit.animate([{ opacity: 0, transform: 'none' }, { opacity: 1, transform: 'none', offset: .02 }, { opacity: 1, transform: `translate(${x}px, ${y}px) rotate(${i * 50}deg)`, offset: .5, easing: 'ease-in' }, { opacity: 0, transform: `translate(${x * 1.15}px, ${y + 110}px) rotate(${i * 95}deg)` }],
      { duration: 900, delay: 620, easing: 'cubic-bezier(.1, .8, .4, 1)', fill: 'backwards' }).finished.then(() => bit.remove(), () => bit.remove());
  }
}
