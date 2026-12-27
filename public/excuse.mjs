// "But...": say what is in the way. The chaser answers in one line and offers a two-minute version of the step.
import { gentle } from './mascot.mjs';
import { portrait, voiceLine } from './chasers.mjs';
import { react } from './alive.mjs';
import { t } from './i18n.mjs';

const $ = (id) => document.getElementById(id);
let asked = 0; // goes up when the panel opens, closes or asks again, so late answers are dropped
let use = null;

// What the page lends to the panel: api, record, chaser, language, startTwo and tomorrow.
export function setUp(page) {
  use = page;
  const panel = $('excuse');
  panel.addEventListener('toggle', (e) => {
    if (e.newState === 'open') return;
    asked++;
    use.stop($('excuseMic'));
    $('excuseVoice').pause();
  });
  panel.querySelectorAll('[data-excuse]').forEach((b) => b.addEventListener('click', () => answer({ excuse: t(b.dataset.excuse) })));
  $('excuseForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const excuse = $('excuseText').value.trim();
    if (excuse) answer({ excuse });
  });
  $('excuseMic').addEventListener('click', () => {
    if (use.stop($('excuseMic'))) return;
    const mine = asked;
    $('excuseError').textContent = '';
    use.record($('excuseMic'), (audio) => mine === asked && answer(audio), (err) => { if (mine === asked) $('excuseError').textContent = err.message; });
  });
  $('excuseHear').addEventListener('click', play);
  $('excuseAgain').addEventListener('click', ask);
}

const play = () => { $('excuseVoice').currentTime = 0; $('excuseVoice').play().catch(() => {}); }; // the words are on the page too

function ask() {
  asked++;
  $('excuseVoice').pause();
  $('excuse').dataset.step = 'ask';
  $('excuseTitle').textContent = t('excuseTitle');
  $('excuseText').value = $('excuseError').textContent = $('excuseStatus').textContent = '';
}

let task = null;
export function openExcuse(about) {
  task = about;
  ask();
  $('excuse').showPopover();
  $('excuseTitle').focus();
}

// The fixed, kind words and the helpline, for someone who sounded in distress somewhere else.
export function openCare() {
  asked++;
  $('excuse').showPopover();
  show({ kind: 'distress' });
}

async function answer(input) {
  const mine = ++asked;
  $('excuseError').textContent = '';
  $('excuseStatus').textContent = t('thinking');
  $('excuse').dataset.step = 'wait';
  try {
    const reply = await use.api('/api/excuse', { task: { title: task.title, summary: task.summary, steps: task.steps.map(({ text, done }) => ({ text, done })) }, language: use.language(), chaser: use.chaser(), ...input });
    if (mine === asked) show(reply);
  } catch (err) {
    if (mine !== asked) return;
    $('excuse').dataset.step = 'ask';
    $('excuseError').textContent = err.message;
  } finally {
    if (mine === asked) $('excuseStatus').textContent = '';
  }
}

function show({ kind, say, tiny, voice }) {
  const care = kind === 'distress'; // no joke, no task, and always the calm friend
  $('excuse').dataset.step = kind;
  $('excuseFace').innerHTML = portrait(care ? 'friend' : use.chaser());
  $('excuseSay').textContent = care ? t('careText') : say;
  $('excuseTiny').textContent = tiny || '';
  $('excuseHear').hidden = !care && !voice;
  $('excuseVoice').src = care ? voiceLine(use.language(), 'care') : voice ? `data:audio/mpeg;base64,${voice}` : '';
  if (care || voice) play();
  $('excuseTwo').onclick = () => use.startTwo(task, tiny);
  $('excuseTomorrow').onclick = () => { $('excuse').hidePopover(); use.tomorrow(task); };
  $('excuseSay').focus();
  if (care) gentle(); else react('excuse');
}
