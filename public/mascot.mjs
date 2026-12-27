// The chaser who sits on the button on the home page, Today and a task: looks around, cheers, dozes off
// and pretends to have been awake all along. It is decoration only, and there is only ever one of it.
import { honk, react } from './alive.mjs';
import { known, portrait } from './chasers.mjs';
import { still } from './scene.mjs';

const box = document.createElement('div');
box.className = 'mascot';
box.setAttribute('aria-hidden', 'true');
let who = '';

export function dress(chaser) {
  if (who === known(chaser)) return;
  who = known(chaser);
  box.innerHTML = `${portrait(who)}<i class="snore"></i>`;
}

// The home page has one place for it, already on the page.
export const goHome = (chaser) => { dress(chaser); document.querySelector('#how .headline').append(box); };

// Puts the mascot beside a heading. It sits on whatever comes next.
export function perch(heading, chaser) {
  dress(chaser);
  const line = document.createElement('div');
  line.className = 'headline';
  line.append(heading, box);
  return line;
}

const seen = () => box.isConnected && box.getClientRects().length > 0;
const mood = (...on) => ['calm', 'peek', 'asleep'].forEach((one) => box.classList.toggle(one, on.includes(one)));
const face = () => box.querySelector('.portrait');
const look = (x, y = 0) => face().style.setProperty('--look', `translate(${x}px, ${y}px)`);
const head = (frames, duration, easing = 'ease-out') => box.querySelector('.head').animate(frames.map((transform) => ({ transform })), { duration, easing });

// Someone who has upset news does not need a joke. The mascot stays away until the page is opened again.
export const gentle = () => { document.body.dataset.gentle = ''; };

let last = Date.now();
function wake() {
  const slept = box.classList.contains('asleep');
  last = Date.now();
  mood();
  if (!slept || still() || !seen()) return;
  const bubble = box.querySelector('.snore');
  bubble.animate([{ transform: 'scale(1.2)', opacity: 1 }, { transform: 'scale(1.9)', opacity: 0 }], { duration: 130 });
  head(['rotate(16deg)', 'translateY(-6%) rotate(-6deg) scale(1.08)', 'translateY(-5%) rotate(5deg) scale(1.08)', 'none'], 520);
  look(0, -3);
  // sleeping? who was sleeping?
  [[620, 3], [1050, -3], [1500, 3], [1900, 0]].forEach(([at, x]) => setTimeout(() => look(x, x ? -1 : 0), at));
}
for (const event of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart']) addEventListener(event, wake, { passive: true, capture: true });

setInterval(() => {
  if (document.hidden || still() || !seen() || document.body.classList.contains('listening') || box.querySelector('.talking')) { last = Math.max(last, Date.now() - 9000); return; }
  const idle = Date.now() - last;
  if (idle > 30000) mood('asleep');
  else if (who === 'friend' && idle > 12000) mood('calm', ...(idle > 19000 && idle < 22000 ? ['peek'] : [])); // meditating, but still checking on you
}, 500);

document.addEventListener('change', (e) => {
  if (e.target.checked && e.target.closest('.steps')) setTimeout(() => react('tick'), 380);
});
box.addEventListener('click', () => {
  if (who === 'driver') honk();
  react(who === 'amma' ? 'excuse' : 'finish');
});
