// Everything that makes Chaser look alive: the on/off switch for motion, the eyes and mouths of the
// chasers, how they react, the horn, and the notes that dodge a finger. It is decoration only.
import { t } from './i18n.mjs';
import { hop, rush, still, watch } from './scene.mjs';

const all = (what, root = document) => [...root.querySelectorAll(what)];
const seen = (node) => node.getClientRects().length > 0;
const awake = () => !document.hidden && !still();

/* ---------- on or off ---------- */

// Follows the device until the person chooses for themselves.
let sound = false; // the horn stays quiet until the person turns it on
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function setUpMotion(state, save, changed) {
  const show = () => {
    const on = state.motion ?? !calm.matches;
    document.documentElement.dataset.motion = on ? 'on' : 'off';
    all('input.motion').forEach((box) => (box.checked = on));
  };
  all('input.motion').forEach((box) => box.addEventListener('change', () => {
    state.motion = box.checked;
    save();
    show();
    changed();
  }));
  const loud = () => all('input.sound').forEach((box) => (box.checked = sound = !!state.sound));
  all('input.sound').forEach((box) => box.addEventListener('change', () => { state.sound = box.checked; save(); loud(); honk(); }));
  loud();
  calm.addEventListener('change', () => { show(); changed(); });
  show();
}

/* ---------- eyes ---------- */

const face = document.getElementById('face'); // the driver inside every auto
const faces = () => [...all('.portrait').filter(seen), face];
function look(node, x, y) {
  const to = `${x}px ${y}px`;
  if (node.dataset.look === to) return; // each change is drawn again, so only real ones count
  node.dataset.look = to;
  node.style.setProperty('--look', `translate(${x}px, ${y}px)`);
}
const near = (n) => Math.max(-3, Math.min(3, Math.round(n)));

let movedAt = 0, waiting = false;
function follow(e) {
  movedAt = Date.now();
  if (waiting || !awake()) return;
  waiting = true;
  setTimeout(() => {
    waiting = false;
    faces().forEach((node) => {
      const box = (node === face ? all('.world ~ .auto').find(seen) : node)?.getBoundingClientRect();
      if (box) look(node, near((e.clientX - box.left - box.width / 2) / 70), near((e.clientY - box.top - box.height / 2) / 70));
    });
  }, 90);
}
addEventListener('pointermove', follow, { passive: true });
addEventListener('pointerdown', follow, { passive: true });

const some = (from, to) => from + Math.random() * (to - from);
const blink = (nodes) => { nodes.forEach((n) => n.classList.add('blink')); setTimeout(() => nodes.forEach((n) => n.classList.remove('blink')), 130); };
(function eyes() {
  setTimeout(() => {
    if (awake()) {
      const now = faces();
      now.forEach((node) => setTimeout(() => {
        blink([node]);
        if (node.dataset.who === 'amma') setTimeout(() => blink([node]), 260); // nothing gets past her
      }, some(0, 500)));
      if (Date.now() - movedAt > 3000) now.forEach((node) => look(node, near(some(-3, 3)), near(some(-1, 2))));
    }
    eyes();
  }, some(2000, 4200));
})();

/* ---------- mouths ---------- */

// How loud a recording is, twenty times a second. It is read from the sound file, so playing it is not touched.
async function loudness(src) {
  const sound = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await (await fetch(src)).arrayBuffer());
  const wave = sound.getChannelData(0), size = Math.floor(sound.sampleRate / 20), out = [];
  for (let i = 0; i < wave.length; i += size) {
    let sum = 0;
    for (let j = i; j < Math.min(i + size, wave.length); j += 4) sum += wave[j] * wave[j];
    out.push(Math.sqrt(sum * 4 / size));
  }
  const top = Math.max(...out, .01);
  return out.map((x) => Math.min(1, x / top * 1.3));
}

// While `audio` plays, the mouths of `who()` move with it.
export function lipSync(audio, who) {
  let timer = 0, heard = null, src = '';
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    all('.talking').forEach((node) => node.classList.remove('talking'));
  };
  audio.addEventListener('playing', () => {
    stop();
    if (still()) return;
    if (src !== audio.src) {
      src = audio.src;
      heard = null;
      const mine = src;
      loudness(src).then((x) => { if (mine === src) heard = x; }).catch(() => {});
    }
    const speakers = who();
    speakers.forEach((node) => node.classList.add('talking'));
    timer = setInterval(() => {
      const open = heard ? heard[Math.floor(audio.currentTime * 20)] || 0 : .5 + .5 * Math.sin(audio.currentTime * 22);
      speakers.forEach((node) => node.style.setProperty('--open', open.toFixed(2)));
    }, 60);
  });
  for (const event of ['pause', 'ended', 'emptied']) audio.addEventListener(event, stop);
}

/* ---------- reactions ---------- */

const turn = (...steps) => steps.map(([deg, y = 0, size = 1]) => ({ transform: `translateY(${y}%) rotate(${deg}deg) scale(${size})` }));
const MOVES = {
  friend: { tick: [turn([0], [4, 5], [-3, -2], [0]), 900], excuse: [turn([0], [-11, 2], [-11, 2], [0]), 1700], finish: [turn([0], [-7, -7], [7, -7], [-5, -4], [0]), 1300] },
  amma: { tick: [turn([0], [0, 9], [0, 0], [0]), 480], excuse: [turn([0], [-10, 1], [-10, 1], [-10, 1], [0], [3, -2, 1.05], [3, -2, 1.05], [3, -2, 1.05], [0]), 2600], finish: [turn([0], [0, 9], [0], [0, 9, 1.06], [0]), 1000] },
  driver: { tick: [turn([0], [-3, -12], [0], [3, -6], [0]), 620], excuse: [turn([0], [9, 3], [9, 3], [-6], [0]), 1200], finish: [turn([0], [-6, -14], [0], [6, -14], [0], [0, -7], [0]), 1300] },
};
// What each chaser does with an excuse: she turns slowly and one eyebrow goes up, he taps the meter.
function hearExcuse(node) {
  const { who } = node.dataset;
  if (who === 'amma') {
    look(node, -3, 0);
    [-2, -1, 0].forEach((x, i) => setTimeout(() => look(node, x, 0), 650 + i * 170));
    setTimeout(() => node.classList.add('raised'), 1300);
    setTimeout(() => node.classList.remove('raised'), 2900);
  }
  if (who === 'driver' && !node.parentElement.querySelector('.meter')) {
    const meter = Object.assign(document.createElement('span'), { className: 'meter' });
    meter.append(document.createElement('b'), t('excuseMeter'));
    node.after(meter);
    let count = 7;
    const ticking = setInterval(() => { meter.firstChild.textContent = String(count += 3).padStart(3, '0'); }, 140);
    meter.firstChild.textContent = '007';
    setTimeout(() => { clearInterval(ticking); meter.remove(); }, 3200);
  }
}
export function react(kind) {
  if (still()) return;
  all('.portrait').filter(seen).forEach((node) => {
    const [frames, duration] = MOVES[node.dataset.who][kind];
    node.querySelector('.head').animate(frames, { duration, easing: 'ease-in-out' });
    if (kind === 'excuse' && (node.parentElement.matches('.mascot') || node.offsetWidth > 60)) hearExcuse(node);
  });
}

/* ---------- the horn ---------- */

let air = null;
export function honk() {
  if (!sound) return;
  try {
    air ??= new AudioContext();
    air.resume().catch(() => {});
    [0, .2].forEach((wait, i) => [392, 494].forEach((pitch) => {
      const at = air.currentTime + .02 + wait, long = i ? .26 : .12;
      const horn = new OscillatorNode(air, { type: 'sawtooth', frequency: pitch }), volume = new GainNode(air, { gain: 0 });
      volume.gain.linearRampToValueAtTime(.05, at + .02);
      volume.gain.setValueAtTime(.05, at + long);
      volume.gain.linearRampToValueAtTime(0, at + long + .05);
      horn.connect(volume).connect(air.destination);
      horn.start(at);
      horn.stop(at + long + .1);
    }));
  } catch {} // no sound: it still hops
}
document.addEventListener('click', (e) => {
  const auto = e.target.closest?.('.world ~ .auto, .world ~ .caught .auto');
  if (!auto || document.body.classList.contains('listening')) return;
  honk();
  hop(auto);
  if (!auto.parentElement.classList.contains('parked')) rush(auto.parentElement, 700);
});

/* ---------- notes that run away ---------- */

const REACH = 150;
let back = 0;
function dodge(e) {
  if (!awake()) return;
  for (const link of all('.runner').filter(seen)) {
    const box = link.getBoundingClientRect(), on = link.contains(e.target); // caught: it stands still to be tapped
    const x = box.left + box.width / 2 - e.clientX, y = box.top + box.height / 2 - e.clientY, far = Math.hypot(x, y) || 1;
    const by = on || far > REACH + box.width / 2 ? 0 : (1 - far / (REACH + box.width / 2)) * 90;
    link.classList.toggle('held', on);
    link.querySelector('.dodge').style.transform = by ? `translate(${Math.max(-40, x / far * by)}px, ${Math.max(-60, Math.min(14, y / far * by))}px) rotate(${Math.sign(x) * by / 6}deg)` : '';
  }
  clearTimeout(back);
  back = setTimeout(() => all('.runner').forEach((link) => { link.classList.remove('held'); link.querySelector('.dodge').style.transform = ''; }), 1400);
}
document.querySelector('.hero').addEventListener('pointermove', dodge, { passive: true });
document.querySelector('.hero').addEventListener('pointerdown', dodge, { passive: true });

/* ---------- the story on the home page ---------- */

const story = document.querySelector('.story');
let beat = -1;
function tell() {
  if (still() || !seen(story)) return;
  const stage = story.firstElementChild, length = story.offsetHeight - stage.offsetHeight;
  const now = Math.max(0, Math.min(3, Math.floor((parseFloat(getComputedStyle(stage).top) - story.getBoundingClientRect().top) / length * 4)));
  if (now === beat) return;
  const first = beat < 0;
  beat = now;
  story.dataset.beat = now;
  if (!first) rush(story, 900);
}
addEventListener('scroll', tell, { passive: true });
export const retell = () => { beat = -1; if (still()) story.dataset.beat = 3; tell(); };
watch(story);
