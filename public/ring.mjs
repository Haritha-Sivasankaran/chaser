// "Chaser calls you": the screen for an incoming call from the chaser. It rings only while Chaser is open, never by itself again
// after a "no", lasts two minutes at most, and asks before it ticks or changes anything.
import { known, portrait } from './chasers.mjs';
import { niceDate, niceTime, longDate, t } from './i18n.mjs';
import { dial } from './line.mjs';
import { still } from './scene.mjs';
import { clock } from './timer.mjs';

const $ = (id) => document.getElementById(id);
const LONGEST = 120000, RINGS = 30000;
const NAMES = { friend: () => t('chaserFriend'), amma: () => t('chaserAmma'), driver: () => t('chaserDriver') };
const NO = { friend: () => t('ringNoFriend'), amma: () => t('ringNoAmma'), driver: () => t('ringNoDriver') };

let use = null, task = null, step = '';
let turn = 0; // goes up with every new stage, so late answers are dropped
let air = null, line = null, said = [], ticking = 0, buzzing = 0;

const at = (stage) => { turn++; clearInterval(ticking); clearTimeout(buzzing); $('ring').dataset.stage = stage; $('ringStatus').textContent = ''; return turn; };
const status = (words) => { $('ringStatus').textContent = words; };
const face = () => $('ringFace').querySelector('.portrait');
export const ringOpen = () => $('ring').matches(':popover-open');

// Browsers allow sound only after a tap, so every tap that leads to a call runs this.
export function warm() {
  try { air ??= new AudioContext(); air.resume().catch(() => {}); } catch {} // no sound: the screen still rings
}

// What the page lends to the screen: api, chaser, language, about, visitor, care, tick, book, remind and checkin.
export function setUpRing(page) {
  use = page;
  const screen = $('ring');
  screen.addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    document.querySelectorAll('#main, #side').forEach((part) => { part.inert = open; });
    if (!open) { at('ready'); hang(); said = []; }
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !ringOpen()) return;
    e.preventDefault();
    if (screen.dataset.stage === 'ringing') decline(); else if (screen.dataset.stage === 'talk') over(); else screen.hidePopover();
  }, true);
  addEventListener('pagehide', () => { if (!line) return;
    line.hang();
    navigator.sendBeacon?.('/api/ring', new Blob([JSON.stringify({ action: 'end', visitor: use.visitor() })], { type: 'application/json' }));
  });
  $('ringNow').addEventListener('click', () => { warm(); ringing(); });
  screen.querySelectorAll('[data-in]').forEach((b) => b.addEventListener('click', () => { warm(); book(Date.now() + b.dataset.in * 60000); }));
  $('ringForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!$('ringTime').value) return $('ringTime').focus();
    const [hour, minute] = $('ringTime').value.split(':'), when = new Date();
    when.setHours(hour, minute, 0, 0);
    if (when <= Date.now()) when.setDate(when.getDate() + 1); // that time has passed, so it means tomorrow
    warm();
    book(+when);
  });
  $('ringAnswer').addEventListener('click', answer);
  $('ringDecline').addEventListener('click', decline);
  $('ringHang').addEventListener('click', () => over());
  $('ringMute').addEventListener('click', () => {
    const on = $('ringMute').getAttribute('aria-pressed') !== 'true';
    line?.mute(on);
    muted(on);
  });
  $('ringTalk').addEventListener('click', () => { screen.hidePopover(); use.checkin(task); });
}

const muted = (on) => { $('ringMute').setAttribute('aria-pressed', on); $('ringMute').lastElementChild.textContent = t(on ? 'ringUnmute' : 'ringMute'); };

function book(when) {
  $('ring').hidePopover();
  use.book(task, when);
}

function show(about) {
  task = about;
  step = task.steps.find((s) => !s.done).text;
  const who = known(use.chaser());
  $('ringFace').innerHTML = `<i class="waves"></i>${portrait(who)}`;
  $('ringPhone').innerHTML = `<span class="skid"><span class="handy">${portrait(who)}</span></span>`;
  $('ringName').textContent = NAMES[who]();
  $('ringAbout').textContent = task.title;
  $('ring').querySelectorAll('.offer [data-in]').forEach((b) => { b.textContent = t('ringIn', { count: b.dataset.in }); });
  if (!ringOpen()) $('ring').showPopover();
}

// The page that offers a call, now or later.
export function openRing(about) {
  show(about);
  at('ready');
  $('ringTitle').focus();
}

/* ---------- it rings ---------- */

export function ringNow(about) { show(about); ringing(); }

function trill() { // two short bells and a pause, like an old telephone
  if (air?.state !== 'running') return;
  for (const start of [0, .55]) for (let i = 0; i < 8; i++) {
    const from = air.currentTime + start + i * .05, tone = new OscillatorNode(air, { type: 'triangle', frequency: i % 2 ? 960 : 770 }), volume = new GainNode(air, { gain: .14 });
    volume.gain.exponentialRampToValueAtTime(.001, from + .16);
    tone.connect(volume).connect(air.destination);
    tone.start(from);
    tone.stop(from + .17);
  }
}

function ringing() {
  at('ringing');
  const ring = () => { trill(); navigator.vibrate?.([400, 150, 400]); };
  ring();
  ticking = setInterval(ring, 2400);
  buzzing = setTimeout(() => decline('missed'), RINGS);
  $('ringName').focus();
}

// "No" is fine. The phone falls flat on its face, the chaser says something silly, and it does not ring again by itself.
function decline(how) {
  at('no');
  navigator.vibrate?.(0);
  $('ringSay').textContent = how === 'missed' ? t('ringMissed') : NO[known(use.chaser())]();
  if (!still()) {
    face().querySelector('.head').animate([{ transform: 'none' }, { transform: 'rotate(180deg) scale(.9)', offset: .3 }, { transform: 'rotate(180deg) translateY(6%)', offset: .6 }, { transform: 'rotate(372deg)', offset: .88 }, { transform: 'rotate(360deg)' }], { duration: 1500, easing: 'ease-in-out' });
  }
  $('ringSay').focus();
}

/* ---------- the call ---------- */

async function answer() {
  warm();
  const mine = at('wait');
  navigator.vibrate?.(0);
  said = [];
  status(t('ringConnecting'));
  $('ringYou').textContent = $('ringSay').textContent = '';
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch(() => { throw new Error(t('errMic')); });
    if (mine !== turn) throw 0;
    const { url, hello } = await use.api('/api/ring', { action: 'start', ...about(), chaser: use.chaser(), today: longDate(), due: use.due(task) });
    if (mine !== turn) { free(); throw 0; }
    line = await dial({ url, hello, stream, air, onOpen: () => mine === turn && talk(), onLine: heard, onEnd });
    if (mine !== turn && $('ring').dataset.stage !== 'talk') hang();
  } catch (err) {
    stream?.getTracks().forEach((track) => track.stop());
    if (mine === turn) failed(err.message);
  }
}

const about = () => ({ visitor: use.visitor(), language: use.language(), task: { title: task.title, step } });
const free = () => use.api('/api/ring', { action: 'end', visitor: use.visitor() }).catch(() => {});

function talk() {
  const mine = at('talk'), end = Date.now() + LONGEST;
  muted(false);
  $('ringSay').textContent = step; // the hello is spoken but not sent as words
  const speaker = face();
  const tock = () => {
    const left = end - Date.now();
    $('ringClock').textContent = t('timeLeft', { time: clock(Math.max(0, left)) });
    const open = still() ? 0 : line?.level() || 0;
    speaker.classList.toggle('talking', open > .02);
    speaker.style.setProperty('--open', open.toFixed(2));
    if (left <= 0) over();
  };
  setTimeout(() => { if (mine === turn) $('ringHang').focus(); }, 0);
  ticking = setInterval(tock, 70);
}

const letters = (words) => words.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export const grows = (old, now) => letters(now).startsWith(letters(old));

// The words of both sides, live. Each line is also checked for someone who needs care, and for a secret said by mistake.
async function heard({ who, words }) {
  // Someone's words come again, longer each time, while they are still talking
  let entry = said.findLast((x) => x.who === who);
  if (entry && grows(entry.words, words)) said.splice(said.indexOf(entry), 1); else entry = { who };
  entry.words = words;
  said.push(entry);
  const mine = said, before = said.findLast((x) => x.who === who && x !== entry)?.words;
  $(who === 'bot' ? 'ringSay' : 'ringYou').textContent = entry.words;
  if (who === 'bot') $('ringYou').textContent = '';
  await new Promise((settled) => setTimeout(settled, 500));
  if (mine !== said || entry.words !== words) return; // there is more to come, and that is what gets checked
  const { care, secret } = await use.api('/api/ring', { action: 'line', who, words: entry.words, before, ...about() }).catch(() => ({}));
  if (mine !== said || !ringOpen()) return;
  if (care) { $('ring').hidePopover(); return use.care(); }
  if (!secret) return;
  if (who === 'user') { // it is taken off the screen and is not used afterwards
    said.splice(said.indexOf(entry), 1);
    if ($('ringYou').textContent === entry.words) $('ringYou').textContent = '';
  }
  status(t('ringSecret'));
}

function hang() {
  const was = line;
  line = null;
  if (was) { was.hang(); free(); }
}

function onEnd(how) {
  if (!line) return; // we hung up
  line = null;
  free();
  if ($('ring').dataset.stage === 'talk') over(); else if (how === 'lost' && ringOpen()) failed(t('ringFail'));
}

function failed(words) {
  hang();
  at('no');
  $('ringSay').textContent = words;
  $('ringTalk').focus();
}

/* ---------- afterwards ---------- */

const two = (n) => String(n).padStart(2, '0');
async function over() {
  const mine = at('wait');
  hang();
  status(t('thinking'));
  let got = {};
  if (said.some((x) => x.who === 'user')) {
    const d = new Date();
    got = await use.api('/api/ring', { action: 'after', said, now: `${d.toLocaleDateString('en-CA')} ${two(d.getHours())}:${two(d.getMinutes())}`, ...about() }).catch((err) => ({ sorry: err.message, done: 'unclear' }));
  }
  if (mine !== turn) return;
  if (got.care) { $('ring').hidePopover(); return use.care(); }
  at('after');
  $('ringAgreed').textContent = got.agreed || got.sorry || t('ringNone');
  const { againDate, againTime } = got, when = againDate && againTime ? +new Date(`${againDate}T${againTime}`) : 0;
  const soon = when && when - Date.now() < 12 * 3600000; // tonight or early tomorrow it can ring; for later it is a reminder
  const cards = [];
  if (['yes', 'unclear'].includes(got.done)) cards.push(ask(t('ringDoneAsk'), step, t('ringTick'), t('wholeNo'), () => use.tick(task, step)));
  if (soon) cards.push(ask(t('ringAgain', { time: niceTime(when) }), '', t('wholeYes'), t('ringNoThanks'), () => use.book(task, when)));
  else if (againDate) cards.push(ask(t('ringRemind', { date: niceDate(againDate) }), '', t('wholeYes'), t('ringNoThanks'), () => use.remind(task, againDate)));
  $('ringAsks').replaceChildren(...cards);
  $('ringOver').focus();
}

// One question with two buttons. Nothing changes without the "yes".
function ask(question, detail, yes, no, run) {
  const box = document.createElement('div');
  box.className = 'tiny';
  box.innerHTML = '<h3></h3><p></p><div class="row"><button type="button" class="main"></button><button type="button"></button></div>';
  const [title, about] = box.children, [agree, leave] = box.querySelectorAll('button');
  title.textContent = question;
  about.textContent = detail;
  agree.textContent = yes;
  leave.textContent = no;
  const gone = () => { box.remove(); if (!$('ringAsks').children.length) $('ring').hidePopover(); };
  agree.addEventListener('click', () => { const left = $('ringAsks').children.length > 1; if (!left) $('ring').hidePopover(); run(); if (left) gone(); });
  leave.addEventListener('click', gone);
  return box;
}
