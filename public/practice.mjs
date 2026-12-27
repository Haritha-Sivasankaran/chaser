// Rehearse a phone call. The chaser plays whoever picks up, by role only, and nobody is really called.
// The talk lives on this page and is gone when it closes.
import { known, portrait } from './chasers.mjs';
import { t } from './i18n.mjs';
import { still } from './scene.mjs';

const $ = (id) => document.getElementById(id);
const TURNS = 6; // the same number as in api/rehearse.js
const ROLES = { bank: () => t('roleBank'), landlord: () => t('roleLandlord'), clinic: () => t('roleClinic'), repair: () => t('roleRepair'), care: () => t('roleCare'), office: () => t('roleOffice') };
const HANDSET = '<svg class="handset" viewBox="0 0 40 96" aria-hidden="true"><g fill="#dd1f67" stroke="#fff" stroke-width="4" stroke-linejoin="round"><path d="M12 22Q2 48 12 74L24 70Q18 48 24 26Z"/><path d="M8 6H30Q36 6 35 14L33 26Q32 31 27 30L10 26Q5 25 5 19V10Q5 6 8 6Z"/><path d="M8 90H30Q36 90 35 82L33 70Q32 65 27 66L10 70Q5 71 5 77V86Q5 90 8 90Z"/></g></svg>';

// Is this step a phone call? The words for "call" and "phone" in the ten languages, as people write them in a step.
const CALL = new RegExp(['\\b(?:call|dial|telephone|ring up|phone (?:the|my|your|them|him|her))\\b', '(?:फ़ोन|फोन|कॉल) (?:कर|लगा|मिला)', 'அழை(?:க்க|யுங்கள்|த்து)', '(?:ஃபோன்|போன்|கால்) (?:செய்|பண்ண)',
  '(?:కాల్|ఫోన్) చే', '(?:ಕರೆ|ಫೋನ್|ಕಾಲ್) ?ಮಾಡ', 'വിളിക്ക|വിളിച്ച|(?:ഫോൺ|കോൾ) ചെയ്', '(?:ফোন|কল) (?:কর|দি|দা)', '(?:ફોન|કૉલ|કોલ) કર', '(?:ਫ਼ੋਨ|ਫੋਨ|ਕਾਲ) ਕਰ'].join('|').normalize('NFC'), 'i');
export const isCall = (step) => CALL.test(step.normalize('NFC'));

let use = null, task = null, step = '', asked = 0; // asked goes up with every question and when the screen closes, so late answers are dropped
let said = [], role = 'office', mood = 'easy';

const at = (stage) => { $('practice').dataset.stage = stage; };
const status = (text) => { $('practiceStatus').textContent = text; };
const play = () => { $('practiceVoice').currentTime = 0; $('practiceVoice').play().catch(() => {}); }; // the words are on the page too
const call = (more) => use.api('/api/rehearse', { task: { title: task.title, summary: task.summary, step }, language: use.language(), chaser: use.chaser(), mood, role, said, ...more });

// What the page lends to the screen: api, record, stop, chaser, language, callRow and care.
export function setUpPractice(page) {
  use = page;
  $('practice').addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    document.querySelectorAll('#main, #side').forEach((part) => { part.inert = open; });
    if (open) return;
    asked++;
    said = [];
    use.stop($('practiceMic'));
    $('practiceVoice').pause();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('practice').matches(':popover-open')) { e.preventDefault(); $('practice').hidePopover(); } }, true);
  $('practiceStart').addEventListener('click', start);
  $('practiceAgain').addEventListener('click', () => { asked++; ready(); });
  $('practiceForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const words = $('practiceText').value.trim();
    if (words) reply({ words });
  });
  $('practiceMic').addEventListener('click', () => {
    if (use.stop($('practiceMic'))) return;
    const mine = asked;
    $('practiceVoice').pause();
    status('');
    use.record($('practiceMic'), (audio) => mine === asked && reply(audio), (err) => { if (mine === asked) status(err.message); });
  });
  $('practiceHear').addEventListener('click', play);
  $('practiceEnd').addEventListener('click', review);
}

function ready() {
  at('ready');
  said = [];
  status('');
  $('practiceVoice').pause();
  $('practiceRole').textContent = '';
  $('practiceFace').innerHTML = portrait(known(use.chaser())) + HANDSET;
  $('practiceText').value = '';
  $('practiceTitle').focus();
}

export function openPractice(about, current) {
  task = about;
  step = current;
  $('practice').showPopover();
  ready();
}

function theirs({ say, voice }) {
  $('practiceSay').textContent = say;
  $('practiceYou').textContent = said.at(-1)?.who === 'caller' ? said.at(-1).words : '';
  said.push({ who: 'you', words: say });
  $('practiceHear').hidden = !voice;
  $('practiceVoice').src = voice ? `data:audio/mpeg;base64,${voice}` : '';
  if (voice) play();
  status(voice ? '' : t('practiceNoVoice'));
  const left = TURNS - said.filter((line) => line.who === 'caller').length;
  $('practiceLeft').textContent = t('practiceLeft', { count: left });
}

async function start() {
  const mine = ++asked;
  mood = $('practice').querySelector('[name=mood]:checked').value;
  at('ringing');
  status(t('practiceRinging'));
  try {
    const answer = await call({ action: 'start' });
    if (mine !== asked) return;
    ({ role } = answer);
    $('practiceRole').textContent = ROLES[role]();
    at('talk');
    if (!still()) $('practiceFace').querySelector('.handset').animate([{ transform: 'translate(34%, 34%) rotate(24deg)' }, { transform: 'translate(8%, -14%) rotate(-6deg)', offset: .7 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
    theirs(answer);
    $('practiceSay').focus();
  } catch (err) {
    if (mine !== asked) return;
    at('ready');
    status(err.message);
  }
}

async function reply(input) {
  const mine = ++asked;
  $('practiceVoice').pause();
  status(t('thinking'));
  $('practice').classList.add('waiting');
  try {
    const answer = await call({ action: 'reply', ...input });
    if (mine !== asked) return;
    $('practiceText').value = '';
    if (answer.kind === 'distress') { $('practice').hidePopover(); return use.care(); }
    if (answer.stop) { // they began to say something nobody should ever hear on a call
      $('practiceYou').textContent = '';
      return status(t('practiceSecret'));
    }
    said.push({ who: 'caller', words: answer.heard });
    theirs(answer);
    if (answer.over) {
      at('over');
      $('practiceEnd').focus();
    }
  } catch (err) {
    if (mine !== asked) return;
    $('practiceText').value = err.heard || input.words || '';
    status(err.heard || input.words ? t('errPractice') : `${err.message} ${t('practiceType')}`);
    $('practiceText').focus();
  } finally {
    if (mine === asked) $('practice').classList.remove('waiting');
  }
}

async function review() {
  use.stop($('practiceMic'));
  if (!said.some((line) => line.who === 'caller')) return $('practice').hidePopover();
  const mine = ++asked;
  const before = $('practice').dataset.stage;
  $('practiceVoice').pause();
  at('wait');
  status(t('thinking'));
  try {
    const { good, line } = await call({ action: 'review' });
    if (mine !== asked) return;
    $('practiceGood').replaceChildren(...good.map((words) => Object.assign(document.createElement('li'), { textContent: words })));
    $('practiceLine').textContent = line;
    $('practiceReal').replaceChildren(use.callRow(task, $('practiceLine'), () => $('practice').hidePopover()));
    status('');
    at('review');
    $('practiceDone').focus();
  } catch (err) {
    if (mine !== asked) return;
    at(before);
    status(err.message);
  }
}
