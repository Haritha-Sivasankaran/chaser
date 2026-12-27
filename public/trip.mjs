// The road trip on the home page and the auto-rickshaw page wipe between main tabs.
// Both are decoration only: only transform and opacity move, and motion off / reduced motion skips them.
import { AUTO, rush, still, watch } from './scene.mjs';

const clamp01 = (n) => Math.max(0, Math.min(1, n));
const ease = (t) => t * t * (3 - 2 * t);

const STOPS = 5;
const HALF = 0.15; // transition half-width inside each stop (leaves >= 70% resting time on every stop)
const MAIN = ['today', 'tasks', 'finished', 'you'];
const norm = (view) => (view === 'journey' ? 'finished' : view);

let section = null;
let track = null;
let stage = null;
let noonEl = null;
let afternoonEl = null;
let eveningEl = null;
let nightEl = null;
let sunEl = null;
let moonEl = null;
let streetEl = null;
let autoEl = null;
let items = [];
let onScreen = false;
let raf = 0;
let scrolled = false;
let lastP = -1;
let activeStop = -1;

let wipeEl = null;
let wipeAnim = null;

function setBoardActive(index) {
  items.forEach((li, i) => li.classList.toggle('is-on', i === index));
}

function clearStyles() {
  for (const el of [noonEl, afternoonEl, eveningEl, nightEl, sunEl, moonEl, autoEl]) {
    if (!el) continue;
    el.style.opacity = '';
    el.style.transform = '';
  }
  stage?.classList.remove('is-night');
  items.forEach((li) => {
    li.style.opacity = '';
    li.style.transform = '';
    li.classList.remove('is-on');
  });
  lastP = -1;
  activeStop = -1;
}

function paint(force = false) {
  raf = 0;
  if (!section || !track || !stage) return;
  if (still()) {
    clearStyles();
    return;
  }
  if (!force && (!onScreen || !section.getClientRects().length)) {
    scrolled = false;
    return;
  }
  if (!section.getClientRects().length) {
    scrolled = false;
    return;
  }

  // Read layout once before writing any styles.
  const trackRect = track.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const barTop = parseFloat(getComputedStyle(stage).top) || 0;
  const trackHeight = track.offsetHeight;
  const stageHeight = stageRect.height;
  const stageWidth = stageRect.width;
  const streetHeight = streetEl.offsetHeight;
  const autoWidth = autoEl.offsetWidth;
  const sunSize = sunEl.offsetWidth;
  const moonSize = moonEl.offsetWidth;

  const length = trackHeight - stageHeight;
  if (length <= 0) {
    scrolled = false;
    return;
  }

  // Compute all values before touching the DOM.
  const p = clamp01((barTop - trackRect.top) / length);
  const u = p * STOPS;

  const skyFade = (k) => ease(clamp01((u - (k - 0.35)) / 0.7));
  const noonOp = skyFade(1);
  const afternoonOp = skyFade(2);
  const eveningOp = skyFade(3);
  const nightOp = skyFade(4);
  const isNight = p >= 0.78;

  const skyH = Math.max(80, stageHeight - streetHeight);
  const horizonY = skyH + sunSize * 0.2;
  const sunT = clamp01(p / 0.88);
  const sunHeight = Math.sin(Math.PI * clamp01(0.18 + p * 0.92));
  const sunX = stageWidth * (0.12 + sunT * 0.72) - sunSize / 2;
  const sunY = horizonY - sunHeight * Math.max(40, skyH - sunSize * 0.7);
  const sunOp = p < 0.86 ? 1 : clamp01((0.94 - p) / 0.08);

  const moonT = clamp01((p - 0.64) / 0.32);
  const eMoon = ease(moonT);
  const moonX = stageWidth * 0.8 - moonSize / 2;
  const moonY = (skyH + moonSize * 0.2) - eMoon * Math.max(40, skyH - moonSize * 0.85);
  const moonOp = clamp01(moonT * 3);

  const autoTravel = Math.min(stageWidth * 0.28, Math.max(40, stageWidth - autoWidth - 32));
  const autoX = p * autoTravel;

  const boards = items.map((_, i) => {
    const enter = i === 0 ? 1 : clamp01((u - (i - HALF)) / (2 * HALF));
    const exit = i === STOPS - 1 ? 0 : clamp01((u - (i + 1 - HALF)) / (2 * HALF));
    const eIn = ease(enter);
    const eOut = ease(exit);
    const xPct = (1 - eIn) * 115 - eOut * 115;
    const opacity = eIn * (1 - eOut);
    return { xPct, opacity, on: opacity > 0.5 };
  });

  const nowStop = Math.min(STOPS - 1, Math.max(0, Math.floor(u)));
  const prevStop = activeStop;
  const prevP = lastP;
  const didScroll = scrolled;
  scrolled = false;
  lastP = p;
  activeStop = nowStop;

  // Write transform, opacity, and active class only.
  noonEl.style.opacity = noonOp.toFixed(3);
  afternoonEl.style.opacity = afternoonOp.toFixed(3);
  eveningEl.style.opacity = eveningOp.toFixed(3);
  nightEl.style.opacity = nightOp.toFixed(3);
  stage.classList.toggle('is-night', isNight);

  sunEl.style.transform = `translate3d(${sunX.toFixed(1)}px, ${sunY.toFixed(1)}px, 0)`;
  sunEl.style.opacity = sunOp.toFixed(3);
  moonEl.style.transform = `translate3d(${moonX.toFixed(1)}px, ${moonY.toFixed(1)}px, 0)`;
  moonEl.style.opacity = moonOp.toFixed(3);

  autoEl.style.transform = `translate3d(${autoX.toFixed(1)}px, 0, 0)`;

  boards.forEach(({ xPct, opacity, on }, i) => {
    const li = items[i];
    li.style.transform = `translate3d(${xPct.toFixed(2)}%, 0, 0)`;
    li.style.opacity = opacity.toFixed(3);
    li.classList.toggle('is-on', on);
  });

  // Spin wheels faster while scrolling or switching stops, matching rush() for the story.
  if (prevStop >= 0 && nowStop !== prevStop) {
    rush(streetEl, 900);
  } else if (didScroll && prevP >= 0 && Math.abs(p - prevP) > 0.002) {
    rush(streetEl, 450);
  }
}

function schedule(fromScroll = false) {
  if (fromScroll) scrolled = true;
  if (raf || !section || !onScreen || still()) return;
  raf = requestAnimationFrame(() => paint(false));
}

function scrollToStop(index) {
  if (still() || !track || !stage) return;
  const trackTop = track.getBoundingClientRect().top + scrollY;
  const barTop = parseFloat(getComputedStyle(stage).top) || 0;
  const length = track.offsetHeight - stage.offsetHeight;
  if (length <= 0) return;
  const target = (index + 0.5) / STOPS;
  stage.scrollLeft = 0;
  scrollTo({ top: Math.max(0, trackTop - barTop + length * target), behavior: 'auto' });
  paint(true);
}

function ensureWipe() {
  if (wipeEl) return wipeEl;
  wipeEl = document.createElement('div');
  wipeEl.className = 'trip-wipe';
  wipeEl.setAttribute('aria-hidden', 'true');
  wipeEl.innerHTML = `<div class="trip-wipe-bunting"></div><div class="trip-wipe-auto auto">${AUTO}</div>`;
  document.body.append(wipeEl);
  return wipeEl;
}

export function setUpTrip() {
  section = document.getElementById('trip');
  ensureWipe();
  if (!section) return;
  track = section.querySelector('.trip-track');
  stage = section.querySelector('.trip-stage');
  noonEl = section.querySelector('.trip-noon');
  afternoonEl = section.querySelector('.trip-afternoon');
  eveningEl = section.querySelector('.trip-evening');
  nightEl = section.querySelector('.trip-night');
  sunEl = section.querySelector('.trip-sun');
  moonEl = section.querySelector('.trip-moon');
  streetEl = section.querySelector('.trip-street');
  autoEl = streetEl?.querySelector('.auto');
  items = [...section.querySelectorAll('.stops > li')];

  if (!track || !stage || !streetEl || !autoEl) return;
  watch(stage);

  if (globalThis.IntersectionObserver) {
    const observer = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (onScreen && !still()) paint(true);
    });
    observer.observe(section);
  } else {
    onScreen = true;
  }

  items.forEach((li, i) => {
    li.querySelector('a')?.addEventListener('focus', () => scrollToStop(i));
  });

  addEventListener('scroll', () => schedule(true), { passive: true });
  addEventListener('resize', () => schedule(false), { passive: true });
  redrawTrip();
}

export function redrawTrip() {
  if (still()) {
    wipeAnim?.cancel();
    wipeAnim = null;
    wipeEl?.classList.remove('is-wiping');
    clearStyles();
    return;
  }
  if (!section || !track || !stage) return;
  if (items.length && lastP < 0) {
    setBoardActive(0);
  }
  paint(true);
}

// A small auto pulls a strip of bunting across the screen between the four main pages.
// Left to right for a later page; right to left for an earlier page.
export function wipe(from, to) {
  if (still() || document.hidden || document.body.hasAttribute('data-gentle')) return;
  const a = MAIN.indexOf(norm(from));
  const b = MAIN.indexOf(norm(to));
  if (a < 0 || b < 0 || a === b) return;
  const el = ensureWipe();
  const back = b < a;

  wipeAnim?.cancel();
  el.classList.toggle('is-back', back);
  el.classList.add('is-wiping');

  const start = back ? 'translate3d(100vw, 0, 0)' : 'translate3d(-100%, 0, 0)';
  const end = back ? 'translate3d(-100%, 0, 0)' : 'translate3d(100vw, 0, 0)';
  const anim = el.animate([{ transform: start }, { transform: end }], {
    duration: 360,
    easing: 'cubic-bezier(.35, 0, .25, 1)',
  });
  wipeAnim = anim;
  anim.finished.finally(() => {
    if (wipeAnim === anim) {
      wipeAnim = null;
      el.classList.remove('is-wiping');
    }
  }).catch(() => {});
}
