// The road trip on the home page and the auto-rickshaw page wipe between main tabs.
// Both are decoration only: only transform and opacity move, and motion off / reduced motion skips them.
import { AUTO, rush, still, watch } from './scene.mjs';

const clamp01 = (n) => Math.max(0, Math.min(1, n));
const ease = (t) => t * t * (3 - 2 * t);

const STOPS = 5;
const HALF = 0.15; // transition half-width inside each stop (leaves >= 70% resting time on every stop)
const RUSH_WAIT = 400;
const MAIN = ['today', 'tasks', 'finished', 'you'];
const norm = (view) => (view === 'journey' ? 'finished' : view);

let section = null;
let track = null;
let stage = null;
let morningEl = null;
let noonEl = null;
let afternoonEl = null;
let eveningEl = null;
let nightEl = null;
let skyEls = [];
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
let lastRushAt = -RUSH_WAIT;
let metrics = null;

let skyStates = [];
const sunState = { opacity: '', transform: '', visibility: '' };
const moonState = { opacity: '', transform: '', visibility: '' };
const autoState = { transform: '' };
let boardStates = [];
let lastIsNight = null;
let lastHasNight = null;
let lastIsLive = null;

let wipeEl = null;
let wipeAnim = null;

const fmtOp = (n) => (n <= 0.0005 ? '0' : n >= 0.9995 ? '1' : n.toFixed(3));

function setStyle(el, cache, prop, value) {
  if (cache[prop] === value) return;
  cache[prop] = value;
  el.style[prop] = value;
}

function setLive(live) {
  const next = !!(live && !still());
  if (!stage || lastIsLive === next) return;
  lastIsLive = next;
  stage.classList.toggle('is-live', next);
  if (!next && lastHasNight !== false) {
    lastHasNight = false;
    stage.classList.remove('has-night');
  }
}

function setBoardActive(index) {
  items.forEach((li, i) => {
    const on = i === index;
    li.classList.toggle('is-on', on);
    if (boardStates[i]) boardStates[i].on = on;
  });
}

function resetCache() {
  for (const st of skyStates) {
    st.opacity = '';
    st.visibility = '';
  }
  sunState.opacity = '';
  sunState.transform = '';
  sunState.visibility = '';
  moonState.opacity = '';
  moonState.transform = '';
  moonState.visibility = '';
  autoState.transform = '';
  for (const st of boardStates) {
    st.opacity = '';
    st.transform = '';
    st.on = null;
    st.moving = null;
  }
  lastIsNight = null;
  lastHasNight = null;
  lastIsLive = null;
  lastP = -1;
  activeStop = -1;
  lastRushAt = -RUSH_WAIT;
}

function clearStyles() {
  for (const el of skyEls) {
    if (!el) continue;
    el.style.opacity = '';
    el.style.visibility = '';
  }
  for (const el of [sunEl, moonEl]) {
    if (!el) continue;
    el.style.opacity = '';
    el.style.transform = '';
    el.style.visibility = '';
  }
  if (autoEl) autoEl.style.transform = '';
  stage?.classList.remove('is-night', 'has-night', 'is-live');
  items.forEach((li) => {
    li.style.opacity = '';
    li.style.transform = '';
    li.classList.remove('is-on', 'is-moving');
  });
  metrics = null;
  resetCache();
}

function measure() {
  if (!section || !track || !stage || !streetEl || !autoEl || !sunEl || !moonEl) {
    metrics = null;
    return null;
  }
  const trackRect = track.getBoundingClientRect();
  if (!trackRect.width && !trackRect.height) {
    metrics = null;
    return null;
  }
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
    metrics = null;
    return null;
  }
  metrics = {
    trackTop: trackRect.top + scrollY,
    barTop,
    length,
    stageWidth,
    stageHeight,
    streetHeight,
    autoWidth,
    sunSize,
    moonSize,
  };
  return metrics;
}

function paint(force = false) {
  raf = 0;
  if (!section || !track || !stage) return;
  if (still()) {
    clearStyles();
    return;
  }
  if (!force && !onScreen) {
    scrolled = false;
    return;
  }

  // On scroll, read only scrollY and reuse cached layout measurements.
  const remeasured = !metrics;
  const m = metrics || measure();
  if (!m) {
    scrolled = false;
    return;
  }

  const p = clamp01((scrollY + m.barTop - m.trackTop) / m.length);
  if (!force && !remeasured && p === lastP) {
    scrolled = false;
    return;
  }
  const u = p * STOPS;

  const skyFade = (k) => ease(clamp01((u - (k - 0.35)) / 0.7));
  const skyOpStrs = skyEls.map((_, i) => (i === 0 ? '1' : fmtOp(skyFade(i))));
  let topOpaque = 0;
  for (let i = 1; i < skyOpStrs.length; i++) {
    if (skyOpStrs[i] === '1') topOpaque = i;
  }
  const isNight = p >= 0.78;
  const hasNight = onScreen && skyOpStrs[4] !== '0';

  const skyH = Math.max(80, m.stageHeight - m.streetHeight);
  const horizonY = skyH + m.sunSize * 0.2;
  const sunT = clamp01(p / 0.88);
  const sunHeight = Math.sin(Math.PI * clamp01(0.18 + p * 0.92));
  const sunX = m.stageWidth * (0.12 + sunT * 0.72) - m.sunSize / 2;
  const sunY = horizonY - sunHeight * Math.max(40, skyH - m.sunSize * 0.7);
  const sunOpStr = fmtOp(p < 0.86 ? 1 : clamp01((0.94 - p) / 0.08));

  const moonT = clamp01((p - 0.64) / 0.32);
  const moonOpStr = fmtOp(clamp01(moonT * 3));
  let moonX = 0;
  let moonY = 0;
  if (moonOpStr !== '0') {
    const eMoon = ease(moonT);
    moonX = m.stageWidth * 0.8 - m.moonSize / 2;
    moonY = (skyH + m.moonSize * 0.2) - eMoon * Math.max(40, skyH - m.moonSize * 0.85);
  }

  const autoTravel = Math.min(m.stageWidth * 0.28, Math.max(40, m.stageWidth - m.autoWidth - 32));
  const autoX = p * autoTravel;

  const boards = items.map((_, i) => {
    const enter = i === 0 ? 1 : clamp01((u - (i - HALF)) / (2 * HALF));
    const exit = i === STOPS - 1 ? 0 : clamp01((u - (i + 1 - HALF)) / (2 * HALF));
    const eIn = ease(enter);
    const eOut = ease(exit);
    const xPct = (1 - eIn) * 115 - eOut * 115;
    const opacity = eIn * (1 - eOut);
    const moving = (eIn > 0.0005 && eIn < 0.9995) || (eOut > 0.0005 && eOut < 0.9995);
    return {
      transform: `translate3d(${xPct.toFixed(2)}%, 0, 0)`,
      opacity: fmtOp(opacity),
      on: opacity > 0.5,
      moving,
    };
  });

  const nowStop = Math.min(STOPS - 1, Math.max(0, Math.floor(u)));
  const prevStop = activeStop;
  const prevP = lastP;
  const didScroll = scrolled;
  scrolled = false;
  lastP = p;
  activeStop = nowStop;

  // Write only properties whose value changed.
  for (let i = 0; i < skyEls.length; i++) {
    const visible = i === topOpaque || (i > topOpaque && skyOpStrs[i] !== '0');
    setStyle(skyEls[i], skyStates[i], 'visibility', visible ? '' : 'hidden');
    if (i > 0 && visible) {
      setStyle(skyEls[i], skyStates[i], 'opacity', skyOpStrs[i]);
    }
  }
  if (lastIsNight !== isNight) {
    lastIsNight = isNight;
    stage.classList.toggle('is-night', isNight);
  }
  if (lastHasNight !== hasNight) {
    lastHasNight = hasNight;
    stage.classList.toggle('has-night', hasNight);
  }

  const sunVisible = sunOpStr !== '0';
  setStyle(sunEl, sunState, 'visibility', sunVisible ? '' : 'hidden');
  setStyle(sunEl, sunState, 'opacity', sunOpStr);
  if (sunVisible) {
    setStyle(sunEl, sunState, 'transform', `translate3d(${sunX.toFixed(1)}px, ${sunY.toFixed(1)}px, 0)`);
  }

  const moonVisible = moonOpStr !== '0';
  setStyle(moonEl, moonState, 'visibility', moonVisible ? '' : 'hidden');
  setStyle(moonEl, moonState, 'opacity', moonOpStr);
  if (moonVisible) {
    setStyle(moonEl, moonState, 'transform', `translate3d(${moonX.toFixed(1)}px, ${moonY.toFixed(1)}px, 0)`);
  }

  setStyle(autoEl, autoState, 'transform', `translate3d(${autoX.toFixed(1)}px, 0, 0)`);

  boards.forEach(({ transform, opacity, on, moving }, i) => {
    const li = items[i];
    const st = boardStates[i];
    setStyle(li, st, 'transform', transform);
    setStyle(li, st, 'opacity', opacity);
    if (st.on !== on) {
      st.on = on;
      li.classList.toggle('is-on', on);
    }
    if (st.moving !== moving) {
      st.moving = moving;
      li.classList.toggle('is-moving', moving);
    }
  });

  // Spin wheels faster while scrolling or switching stops, at most once every 400 ms.
  const rushTime = prevStop >= 0 && nowStop !== prevStop
    ? 900
    : didScroll && prevP >= 0 && Math.abs(p - prevP) > 0.002
      ? 450
      : 0;
  if (rushTime) {
    const now = performance.now();
    if (now - lastRushAt >= RUSH_WAIT) {
      lastRushAt = now;
      rush(streetEl, rushTime);
    }
  }
}

function schedule(fromScroll = false) {
  if (fromScroll) scrolled = true;
  if (raf || !section || !onScreen || still()) return;
  raf = requestAnimationFrame(() => paint(false));
}

function scrollToStop(index) {
  if (still() || !track || !stage) return;
  const m = measure();
  if (!m) return;
  const target = (index + 0.5) / STOPS;
  stage.scrollLeft = 0;
  scrollTo({ top: Math.max(0, m.trackTop - m.barTop + m.length * target), behavior: 'auto' });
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
  morningEl = section.querySelector('.trip-morning');
  noonEl = section.querySelector('.trip-noon');
  afternoonEl = section.querySelector('.trip-afternoon');
  eveningEl = section.querySelector('.trip-evening');
  nightEl = section.querySelector('.trip-night');
  skyEls = [morningEl, noonEl, afternoonEl, eveningEl, nightEl];
  sunEl = section.querySelector('.trip-sun');
  moonEl = section.querySelector('.trip-moon');
  streetEl = section.querySelector('.trip-street');
  autoEl = streetEl?.querySelector('.auto');
  items = [...section.querySelectorAll('.stops > li')];

  if (!track || !stage || !streetEl || !autoEl || !sunEl || !moonEl || skyEls.some((el) => !el)) return;
  skyStates = skyEls.map(() => ({ opacity: '', visibility: '' }));
  boardStates = items.map(() => ({ opacity: '', transform: '', on: null, moving: null }));
  watch(stage);

  if (globalThis.IntersectionObserver) {
    const observer = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (onScreen) {
        metrics = null;
        if (!still()) {
          setLive(true);
          paint(true);
        }
      } else {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        setLive(false);
      }
    });
    observer.observe(section);
  } else {
    onScreen = true;
    setLive(true);
  }

  if (globalThis.ResizeObserver) {
    const resizeObserver = new ResizeObserver(() => {
      metrics = null;
      if (onScreen && !still()) schedule(false);
    });
    resizeObserver.observe(track);
    resizeObserver.observe(stage);
  }

  items.forEach((li, i) => {
    li.querySelector('a')?.addEventListener('focus', () => scrollToStop(i));
  });

  addEventListener('scroll', () => schedule(true), { passive: true });
  addEventListener('resize', () => {
    metrics = null;
    schedule(false);
  }, { passive: true });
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
  metrics = null;
  setLive(onScreen);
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
