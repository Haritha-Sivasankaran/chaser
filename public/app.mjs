import { SEND_SCOPE, encodeReply, sendReply } from './gmail.mjs';
import { LANGUAGES, explain, fillPage, firstLanguage, loadLanguage, longDate, niceDate, niceTime, t, weekday } from './i18n.mjs';
import { badge, chooser, hush, known, portrait, sample as sampleVoice, seat } from './chasers.mjs';
import { openCare, openExcuse, setUp } from './excuse.mjs';
import { isCall, openPractice, setUpPractice } from './practice.mjs';
import { dropdown, showChoice } from './picker.mjs';
import { AUTO, WORLD, catchNote, drawNote, drive, keepUp, onResize, places, still, street, watch } from './scene.mjs';
import { drawSky, openHome } from './opening.mjs';
import { lipSync, react, retell, setUpMotion } from './alive.mjs';
import { redrawTrip, setUpTrip, wipe } from './trip.mjs';
import { endGuide, guiding, startGuide } from './guide.mjs';
import { callLink, emailLink, findEmail, findPhone, fly, follow, isEmail, readPhone, whatsappLink } from './reach.mjs';
import { dropDate, googleLink, makeIcs, saveIcs, turnTo } from './calendar.mjs';
import { finale } from './finish.mjs';
import { dress, goHome, perch } from './mascot.mjs';
import { pullUp, setOff } from './jokes.mjs';
import { openRing, ringNow, ringOpen, setUpRing } from './ring.mjs';
import { setUpNudges } from './nudges.mjs';
import { openRecap, setUpRecap } from './recap.mjs';
import { stampArt, drawJourney, drawStamp } from './journey.mjs';
import { lastSevenDays, loadState, pickTask, stampTrips, tick, weekOf } from './tasks.mjs';
import { clock, pauseTimer, resumeTimer, startTimer, timeLeft } from './timer.mjs';

const $ = (id) => document.getElementById(id);

// Tasks live only in this browser.
const state = loadState(JSON.parse(localStorage.getItem('chaser') || '{}'), firstLanguage(navigator.languages));
stampTrips(state); // tasks finished before there were stamps
let nudges = null;
const save = () => { stampTrips(state); localStorage.setItem('chaser', JSON.stringify(state)); nudges?.plan(); };
const visitor = () => { // a random name for this browser, so that calls and nudges can be counted. It says nothing about the person
  if (!state.visitor) { state.visitor = crypto.randomUUID(); save(); }
  return state.visitor;
};

state.guided ??= state.tasks.length > 0; // the first-visit guide is for people who have just arrived

const today = () => new Date().toLocaleDateString('en-CA');
const daysTo = (date) => Math.round((Date.parse(date) - Date.parse(today())) / 86400000);

function dueText(task) {
  if (!task.deadline) return t('noDeadline');
  const n = daysTo(task.deadline);
  if (n < 0) return n === -1 ? t('overdueOne') : t('overdue', { days: -n });
  return n === 0 ? t('dueToday') : n === 1 ? t('dueTomorrow') : t('dueOn', { date: niceDate(task.deadline) });
}

const byDeadline = (a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999');
const openTasks = () => state.tasks.filter((x) => !x.done).sort(byDeadline);
const nextTask = () => openTasks().find((x) => !x.remindOn || x.remindOn <= today());

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function api(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error(t('errWrong')); });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Vercel's own errors, such as the firewall's, do not carry a message written for people
    const message = typeof out.error === 'string' && out.error ? explain(out.error) : t(res.status === 429 ? 'errBusy' : 'errWrong');
    throw Object.assign(new Error(message), { heard: out.heard });
  }
  return out;
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error(t('errOpenFile')));
  reader.readAsDataURL(blob);
});

/* ---------- Gmail replies ---------- */

let gmailToken = '';
let gmailExpires = 0;
let connectingGmail = false;
const pendingReplies = new Set();
const replyAudio = new Audio();
const gmailReady = fetch('/api/gmail-config')
  .then((res) => res.json())
  .then(({ clientId }) => {
    if (!clientId) return;
    const script = el('script', { src: 'https://accounts.google.com/gsi/client' });
    return new Promise((resolve) => {
      script.addEventListener('load', () => resolve(clientId));
      script.addEventListener('error', () => resolve(''));
      document.head.append(script);
    });
  }).catch(() => '');

function connectGmail(clientId, status, button) {
  if (connectingGmail) return;
  connectingGmail = true;
  button.disabled = true;
  const finish = (message) => {
    status.textContent = message;
    button.disabled = false;
    connectingGmail = false;
  };
  try {
    const gmailConnect = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SEND_SCOPE,
      include_granted_scopes: false,
      callback: (result) => {
        if (!result.access_token || !google.accounts.oauth2.hasGrantedAllScopes(result, SEND_SCOPE)) {
          return finish(t('gmailDenied'));
        }
        gmailToken = result.access_token;
        gmailExpires = Date.now() + Number(result.expires_in) * 1000;
        finish(t('gmailConnected'));
      },
      error_callback: () => finish(t('gmailFailed')),
    });
    gmailConnect.requestAccessToken({ prompt: 'select_account' });
  } catch {
    finish(t('gmailFailed'));
  }
}

function markReplySent(task, messageId) {
  task.replySentId = messageId;
  let step = task.steps.find((item) => item.kind === 'email_reply');
  if (!step) {
    step = { text: t('sendEmailStep'), kind: 'email_reply' };
    task.steps.push(step);
  }
  tick(state, step, true, today());
  task.done = task.steps.every((item) => item.done);
  update(task);
}

/* ---------- send it from your own app ---------- */

// Buttons that open the person's own app with the draft filled in. Chaser cannot see what happens there, so it asks.
function sendRow(task, { kind, box, subject, email, opened, onYes }) {
  const facts = [task.title, task.summary, ...task.steps.map((s) => s.text)].join('\n');
  const contact = task.contact ??= { phone: findPhone(facts), email: task.replyTo || findEmail(facts) };
  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const phone = el('input', { type: 'tel', name: 'phone', value: contact.phone, maxLength: 24, autocomplete: 'off' });
  phone.addEventListener('input', () => { contact.phone = phone.value; save(); });
  const address = email || el('input', { type: 'email', name: 'email', value: contact.email, maxLength: 254, autocomplete: 'off' });
  if (!email) address.addEventListener('input', () => { contact.email = address.value; save(); });
  const call = kind === 'call';

  const asked = el('div', { className: 'stack asked', hidden: !opened.at }, el('p', {}, el('strong', { textContent: t(call ? 'askCall' : 'askMessage'), tabIndex: -1 })),
    el('div', { className: 'row' }, button(t('yes'), () => { delete opened.at; onYes(); }, { className: 'main' }),
      button(t('notYet'), () => { delete opened.at; save(); asked.hidden = true; })));
  const ask = () => { opened.at = Date.now(); save(); asked.hidden = false; };

  const stop = (text, field) => { status.textContent = text; field?.focus(); };
  const go = async (from, link, note = '') => {
    if (row.classList.contains('going')) return;
    row.classList.add('going'); // a second tap must not open it twice
    status.textContent = note;
    if (!still()) await fly(box, from);
    follow(link);
    ask();
    setTimeout(() => row.classList.remove('going'), 600);
  };
  const ready = () => {
    if (!box.value.trim()) return stop(t('errSubject'), box);
    if (blanksIn(box.value).length) return stop(t('fillFirst'));
    return true;
  };
  const written = () => (phone.value.trim() ? readPhone(phone.value) : null);
  const whatsapp = button(t('sendWhatsapp'), () => {
    if (!ready()) return;
    const number = written();
    if (phone.value.trim() && !number) return stop(t('badPhone'), phone);
    go(whatsapp, whatsappLink(box.value, number), number?.whatsapp ? '' : t('pickInWhatsapp'));
  }, { iconName: 'chat' });
  const mail = button(t('sendEmail'), () => {
    if (!ready()) return;
    const to = address.value.trim();
    if (to && !isEmail(to)) return stop(t('errRecipient'), address);
    const { link, cut } = emailLink({ to, subject: subject(), text: box.value });
    if (cut) navigator.clipboard?.writeText(box.value).catch(() => {});
    go(mail, link, cut ? t('longCopied') : '');
  }, { iconName: 'mail' });
  const ring = button(t('makeCall'), () => {
    if (!phone.value.trim()) return stop(t('needPhone'), phone);
    const number = written();
    if (!number) return stop(t('badPhone'), phone);
    go(ring, callLink(number), t('callFromPhone', { number: phone.value.trim() }));
  }, { iconName: 'phone' });
  (call ? ring : whatsapp).classList.add('main');
  const row = el('div', { className: 'row sending' }, ...(call ? [ring] : [whatsapp, mail, ring]));
  return el('section', { className: 'reach' }, el('h3', { textContent: t(call ? 'callTitle' : 'sendTitle') }),
    el('div', { className: 'whom' }, el('label', {}, t('theirPhone'), phone), ...(call || email ? [] : [el('label', {}, t('theirEmail'), address)])),
    row, el('p', { className: 'small', textContent: t(call ? 'callNote' : 'sendNote') }), status, asked);
}

/* ---------- email reply ---------- */

function replyEditor(task) {
  const to = el('input', { type: 'email', name: 'to', value: task.replyTo || '', required: true, maxLength: 254 });
  const subject = el('input', { name: 'subject', value: task.replySubject ?? task.title, required: true, maxLength: 160 });
  const message = el('textarea', { name: 'message', value: task.draftReply, required: true, maxLength: 2000 });
  const form = el('form', { className: 'fields' },
    el('label', {}, t('to'), to), el('label', {}, t('subject'), subject), el('label', {}, t('message'), message));
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', () => {
    task.replyTo = to.value;
    task.replySubject = subject.value;
    task.draftReply = message.value;
    save();
  });
  const details = el('details', { className: 'reply', open: !!task.replySentId },
    el('summary', { textContent: task.replySentId ? t('replySent') : t('reviewReply') }), form);
  if (task.replySentId) {
    form.querySelectorAll('input, textarea').forEach((field) => (field.readOnly = true));
    return details;
  }

  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const connect = el('button', { type: 'button', textContent: t('connectGmail'), disabled: true });
  const send = el('button', { type: 'button', textContent: t('sendReply'), className: 'main', disabled: true });
  const read = el('button', { type: 'button', textContent: t('readAloud') });
  const approve = el('button', { type: 'button', textContent: t('approveVoice'), disabled: true });
  const heard = el('p', { className: 'status' });
  heard.setAttribute('role', 'status');
  const gmailRow = el('div', { className: 'row', hidden: true }, connect, approve, send);
  form.append(sendRow(task, { kind: 'message', box: message, email: to, subject: () => subject.value.trim(), opened: task.replyOpened ??= {}, onYes: () => {
    const step = task.steps.find((s) => s.kind === 'email_reply' && !s.done);
    if (step) tick(state, step, true, today());
    task.done = task.steps.every((s) => s.done);
    update(task);
  } }), el('div', { className: 'row' }, read), gmailRow, status, heard);
  gmailReady.then((clientId) => {
    if (!clientId) return; // sending from their own app always works
    gmailRow.hidden = false;
    connect.disabled = send.disabled = approve.disabled = false;
    connect.addEventListener('click', () => connectGmail(clientId, status, connect));
  });

  const draft = () => ({ to: to.value.trim(), subject: subject.value.trim(), message: message.value });
  async function deliver(reply) {
    if (pendingReplies.has(task.id) || task.replySentId) return;
    if (!gmailToken || gmailExpires <= Date.now()) {
      status.textContent = t('gmailFirst');
      return;
    }
    pendingReplies.add(task.id);
    const controls = form.querySelectorAll('input, textarea, button');
    controls.forEach((field) => (field.disabled = true));
    status.textContent = t('sending');
    try {
      const id = await sendReply(gmailToken, reply);
      if (!id) {
        gmailToken = '';
        status.textContent = t('gmailExpired');
        return;
      }
      task.replyTo = reply.to;
      task.replySubject = reply.subject;
      task.draftReply = reply.message;
      markReplySent(task, id);
    } catch (err) {
      status.textContent = explain(err.message);
    } finally {
      pendingReplies.delete(task.id);
      controls.forEach((field) => (field.disabled = false));
    }
  }
  form.addEventListener('submit', (event) => {
    if (send.disabled || !form.reportValidity()) return;
    const reply = draft();
    try { encodeReply(reply); } catch (err) { status.textContent = explain(err.message); return; }
    if (confirm(t('confirmSend', { email: reply.to }))) deliver(reply);
  });
  send.type = 'submit';

  read.addEventListener('click', async () => {
    if (recorder || requestingMic) return;
    heard.textContent = '';
    read.disabled = approve.disabled = true;
    $('voice').pause();
    replyAudio.pause();
    status.textContent = t('preparingAudio');
    try {
      const { voice } = await api('/api/reply-voice', {
        action: 'preview', message: message.value, language: task.replyLanguage || state.language,
      });
      if (!form.isConnected) return;
      replyAudio.src = 'data:audio/mpeg;base64,' + voice;
      await replyAudio.play();
      status.textContent = '';
    } catch (err) {
      status.textContent = t('readFailed') + ' ' + err.message;
    } finally {
      read.disabled = false;
      approve.disabled = send.disabled;
    }
  });

  approve.addEventListener('click', () => {
    if (recorder?.button === approve) return recorder.instance.stop();
    if (recorder || requestingMic || pendingReplies.has(task.id)) return;
    if (!gmailToken || gmailExpires <= Date.now()) {
      status.textContent = t('gmailFirst');
      return;
    }
    if (!form.reportValidity()) return;
    const reply = draft();
    try { encodeReply(reply); } catch (err) { status.textContent = explain(err.message); return; }
    const approvingToken = gmailToken;
    heard.textContent = '';
    replyAudio.pause();
    $('voice').pause();
    const fields = [to, subject, message, connect, read, send];
    fields.forEach((field) => (field.disabled = true));
    status.textContent = t('saySendIt');
    recordVoice(approve, async (audio) => {
      approve.disabled = true;
      const result = await api('/api/reply-voice', { action: 'approve', ...audio });
      if (!form.isConnected || !details.open) return;
      heard.textContent = result.heard ? t('youSaid', { text: result.heard }) : '';
      if (result.approved && approvingToken !== gmailToken) {
        status.textContent = t('gmailChanged');
        return;
      }
      if (result.approved) await deliver(reply);
      else status.textContent = t('replyPending');
    }, (error) => { status.textContent = error.message; }, () => {
      fields.forEach((field) => (field.disabled = false));
      approve.disabled = false;
    });
  });
  details.addEventListener('toggle', () => { if (!details.open) replyAudio.pause(); });
  return details;
}

/* ---------- do part of it for me ---------- */

let helping = null;     // the task whose draft is being written
let autoHelp = false;   // true when the check-in asked for help, so the draft starts straight away
const HELP_ASK = { message: 'askMessage', call: 'askCall', checklist: 'askList' };
const blanksIn = (text) => [...new Set(text.match(/\[[^\[\]\n]{1,80}\]/g))];

async function writeHelp(task, language) {
  if (helping) return;
  const step = task.steps.find((s) => !s.done);
  helping = task;
  const redraw = () => { if (showing('task', task)) $('help')?.replaceWith(helpBox(task)); };
  redraw();
  let problem = '';
  try {
    const { kind, title, body, items } = await api('/api/help', { task, language });
    const list = items.map((item) => `• ${item}`).join('\n');
    const words = { number: t('blankNumber'), email: t('blankEmail'), link: t('blankLink') }; // blanks the server adds
    const text = [body, list].filter(Boolean).join('\n\n');
    task.help = { step: step.text, kind, title, language, text: (language === state.language ? text.replace(/\[(number|email|link)\]/g, (blank, word) => `[${words[word]}]`) : text).slice(0, 2000), edited: false };
    save();
  } catch (err) {
    problem = err.message;
  }
  helping = null;
  redraw();
  if (!showing('task', task) || !$('help')) return;
  $('help').querySelector('.error:last-child').textContent = problem;
  (problem ? document.querySelector('#task .helpers button') : $('help').querySelector('h2'))?.focus();
}

function helpBox(task) {
  const step = task.steps.find((s) => !s.done);
  const help = task.help?.step === step.text ? task.help : null;
  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const error = el('p', { className: 'error' });
  error.setAttribute('role', 'alert');
  if (helping === task) {
    status.textContent = t('working');
    return el('section', { id: 'help', className: 'help' }, status, el('div', { className: 'progress' }), error);
  }
  if (!help) {
    return el('section', { id: 'help', className: 'ask' }, error); // the button that starts it is in the row of helpers
  }

  const box = el('textarea', { value: help.text, maxLength: 2000, lang: help.language });
  const blanks = el('div', { className: 'stack' });
  const showBlanks = () => {
    const found = blanksIn(box.value);
    blanks.hidden = !found.length;
    blanks.replaceChildren(el('p', { textContent: t('fillBlanks') }), el('div', { className: 'row' },
      ...found.map((blank) => button(blank, () => {
        const at = box.value.indexOf(blank);
        box.focus();
        box.setSelectionRange(at, at + blank.length);
      }, { className: 'blank' }))));
  };
  showBlanks();
  box.addEventListener('input', () => {
    help.text = box.value;
    help.edited = true;
    showBlanks();
    save();
  });

  const finish = () => {
    tick(state, step, true, today());
    task.done = task.steps.every((s) => s.done);
    update(task);
    if (showing('task', task)) $('taskBody').querySelector('h1').focus();
  };
  const reach = help.kind === 'checklist' ? null : sendRow(task, { kind: help.kind, box, subject: () => help.title, opened: help, onYes: finish });
  const asked = reach?.querySelector('.asked') || el('div', { className: 'stack', hidden: true }, el('p', {}, el('strong', { textContent: t(HELP_ASK[help.kind]) })),
    el('div', { className: 'row' }, button(t('yes'), finish, { className: 'main' }), button(t('notYet'), () => { asked.hidden = true; })));
  const ask = () => { asked.hidden = false; };

  const actions = el('div', { className: 'row tools' }, button(t('copy'), async () => {
    try {
      await navigator.clipboard.writeText(box.value);
      status.textContent = t('copied');
    } catch {
      box.select();
      status.textContent = t('copyBlocked');
    }
    ask();
  }));
  if (navigator.share) {
    actions.append(button(t('share'), async () => {
      try {
        await navigator.share({ text: box.value });
        ask();
      } catch (err) {
        if (err.name !== 'AbortError') status.textContent = t('shareFailed');
      }
    }));
  }
  const read = button(t('readAloud'), async () => {
    if (recorder || requestingMic || !box.value.trim()) return;
    read.disabled = true;
    replyAudio.pause();
    status.textContent = t('preparingAudio');
    try {
      const { voice } = await api('/api/reply-voice', { action: 'preview', message: box.value, language: help.language });
      if (!box.isConnected) return;
      replyAudio.src = 'data:audio/mpeg;base64,' + voice;
      await replyAudio.play();
      status.textContent = '';
    } catch (err) {
      status.textContent = t('readFailed') + ' ' + err.message;
    } finally {
      read.disabled = false;
    }
  }, { iconName: 'sound' });
  actions.append(read);
  if (help.kind === 'message' && !task.replySentId) {
    const gmail = button(t('sendByEmail'), () => {
      if (blanksIn(box.value).length) {
        status.textContent = t('fillFirst');
        return;
      }
      if (task.draftReply?.trim() && task.draftReply !== box.value && !confirm(t('replaceReply'))) return;
      task.draftReply = box.value;
      task.replySubject = help.title;
      task.replyLanguage = help.language;
      task.steps.forEach((s) => { if (s.kind === 'email_reply') delete s.kind; });
      step.kind = 'email_reply'; // sending the email is what finishes this step
      update();
      const reply = $('taskBody').querySelector('.reply');
      reply.open = true;
      reply.querySelector('[name=to]').focus();
    }, { iconName: 'mail' });
    gmail.hidden = true;
    gmailReady.then((clientId) => { gmail.hidden = !clientId; });
    actions.append(gmail);
  }

  // Speech is tidied and shown first. The draft changes only when one of these buttons is tapped.
  const said = el('div', { className: 'stack said', hidden: true });
  const say = button(el('span', { textContent: t('sayYourWay') }), () => {
    if (recorder?.button === say) return recorder.instance.stop();
    if (recorder || requestingMic) return;
    replyAudio.pause();
    said.hidden = true;
    status.textContent = t('listening');
    recordVoice(say, async (audio) => {
      status.textContent = t('thinking');
      say.disabled = true;
      const { text } = await api('/api/draft', { action: 'dictate', language: help.language, ...audio });
      status.textContent = '';
      const put = (value) => {
        box.value = value.slice(0, 2000);
        box.dispatchEvent(new Event('input'));
        said.hidden = true;
        box.focus();
      };
      const words = el('p', { textContent: text, lang: help.language });
      said.replaceChildren(el('p', {}, el('strong', { textContent: t('heardDraft') })), words, el('div', { className: 'row tools' },
        button(t('useThis'), () => put(text), { className: 'dark' }),
        button(t('addEnd'), () => put(`${box.value.trimEnd()}\n\n${text}`)),
        button(t('leaveOut'), () => { said.hidden = true; say.focus(); })));
      said.hidden = false;
    }, (error) => { status.textContent = error.message; }, () => { say.disabled = false; });
  }, { iconName: 'mic' });
  say.lastChild.setAttribute('data-label', '');

  const picker = el('select', {}, ...Object.entries(LANGUAGES).map(([value, name]) => el('option', { value, textContent: name })));
  picker.value = help.language;
  const chooser = el('label', {}, t('language'), picker);
  picker.ariaLabel = t('language');
  dropdown(picker);
  const chosen = picker.previousElementSibling; // the button people see in place of the <select>
  const redraw = () => {
    save();
    if (!showing('task', task) || !$('help')) return;
    $('help').replaceWith(helpBox(task));
    $('help').querySelector('h2').focus();
  };
  const toOther = button(t('translateDraft'), async () => {
    if (!box.value.trim()) return;
    if (picker.value === help.language) {
      status.textContent = t('chooseOther');
      return chosen.focus();
    }
    const [from, language] = [help.language, picker.value];
    status.textContent = t('translating');
    const locked = [box, toOther, again, say, picker, chosen];
    locked.forEach((x) => (x.disabled = true));
    try {
      const { text, title } = await api('/api/draft', { action: 'translate', text: box.value, title: help.title, from, language });
      if (task.help !== help) return;
      const before = { text: help.text, title: help.title, language: from };
      Object.assign(help, { text: text.slice(0, 2000), title, language, edited: true, other: before, translated: true });
      redraw();
    } catch (err) {
      status.textContent = err.message;
      locked.forEach((x) => (x.disabled = false));
    }
  });
  const swap = help.other && button(t(help.translated ? 'showOriginal' : 'showTranslation'), () => {
    const { text, title, language } = help;
    Object.assign(help, help.other, { other: { text, title, language }, translated: !help.translated });
    redraw();
  });
  const again = button(t('writeAgain'), () => {
    if (help.edited && !confirm(t('confirmAgain'))) return;
    replyAudio.pause();
    writeHelp(task, picker.value);
  });
  return el('section', { id: 'help', className: 'help' }, el('h2', { textContent: help.title, tabIndex: -1 }),
    el('label', {}, t('checkEdit'), box), blanks, say, said, ...(reach ? [reach] : []), actions, status, ...(reach ? [] : [asked]),
    el('h3', { textContent: t('otherLanguage') }), chooser,
    el('div', { className: 'row tools' }, toOther, ...(swap ? [swap] : []), again), error);
}

/* ---------- stay with me ---------- */

// The timer belongs to one step. It is dropped if that step is ticked, the task goes, or it ran out hours ago.
function timerTask() {
  const { timer } = state;
  if (!timer) return null;
  const task = state.tasks.find((x) => x.id === timer.taskId);
  const step = task?.steps.find((s) => !s.done);
  const forgotten = timer.paused === null && Date.now() - timer.endsAt > 6 * 3600000;
  if (step?.text === timer.step && !forgotten) return task;
  state.timer = null;
  save();
  return null;
}

function stayWith(task, minutes, tiny = '') {
  const other = timerTask();
  if (other && other !== task && !confirm(t('confirmTimer', { title: other.title }))) return;
  state.timer = { ...startTimer(minutes, Date.now()), taskId: task.id, step: task.steps.find((s) => !s.done).text, tiny };
  save();
  readyChime();
  location.hash = `#focus/${task.id}`;
}

// The three ways to get help with a step, together and in the same order wherever a step is shown.
function helpers(task, doPart, onTask = false) {
  const stay = el('div', { className: 'stack stay', hidden: true }, el('h3', { textContent: t('stayTitle') }),
    el('div', { className: 'row minutes' }, ...[5, 10, 25].map((minutes) => button(t('minutes', { count: minutes }), () => stayWith(task, minutes), { className: minutes === 10 ? 'main' : '' }))));
  const company = button(t('stayWith'), () => {
    if (timerTask() === task) return void (location.hash = `#focus/${task.id}`);
    stay.hidden = !stay.hidden;
    company.setAttribute('aria-expanded', !stay.hidden);
    if (!stay.hidden) stay.querySelector('.main').focus();
  }, { iconName: 'timer' });
  company.setAttribute('aria-expanded', false);
  const step = task.steps.find((s) => !s.done);
  const calls = isCall(step.text) || (task.help?.kind === 'call' && task.help.step === step.text);
  return el('div', { className: 'hand' }, el('h3', { textContent: t('needHand') }), ...(calls ? [button(t('practise'), () => openPractice(task, step.text), { iconName: 'phone', className: 'practise' })] : []), callRow(task), ...(onTask && !task.done ? [nudgeRow(task)] : []), el('div', { className: 'helpers' },
    button(t('doPart'), doPart, { iconName: 'help' }), company, button(t('noMood'), () => openExcuse(task), { iconName: 'moon' })), stay);
}

// A call from the chaser: now, or at a time that was picked. It can ring only while Chaser is open.
function callRow(task) {
  if (booked()?.id !== task.id) return button(t('ringMe'), () => openRing(task), { iconName: 'phone', className: 'callme' });
  return el('p', { className: 'booked' }, t('ringBooked', { time: niceTime(state.ring.at) }), button(t('ringCancel'), () => { state.ring = null; update(); }, { className: 'small' }));
}
const LATE = 3 * 3600000; // after this a missed call is let go
function booked() {
  const { ring } = state;
  if (!ring) return null;
  const task = state.tasks.find((x) => x.id === ring.id);
  if (task && !task.done && Date.now() - ring.at < LATE) return ring;
  state.ring = null;
  save();
  return null;
}
// It never rings over something the person is in the middle of; it waits until that is finished.
function ringIfDue() {
  if (!booked() || state.ring.at > Date.now() || recorder || requestingMic || guiding() || document.hidden) return;
  if (['focus', 'checkin'].includes(route.view) || document.activeElement?.matches('input, textarea, select') || document.querySelector(':popover-open')) return;
  const task = state.tasks.find((x) => x.id === state.ring.id);
  state.ring = null;
  update();
  ringNow(task);
}

let sound = null;
let rang = null; // the timer that has already rung, so it rings once
function readyChime() { // browsers allow sound only after a tap, so this runs on one
  try {
    sound ??= new AudioContext();
    sound.resume().catch(() => {});
  } catch {} // no sound: the screen still says that time is up
}
function chime() {
  if (sound?.state !== 'running' || recorder) return;
  [523, 659].forEach((pitch, i) => {
    const at = sound.currentTime + i * 0.35;
    const tone = new OscillatorNode(sound, { frequency: pitch });
    const volume = new GainNode(sound, { gain: 0 });
    volume.gain.linearRampToValueAtTime(0.2, at + 0.05);
    volume.gain.linearRampToValueAtTime(0, at + 1.2);
    tone.connect(volume).connect(sound.destination);
    tone.start(at);
    tone.stop(at + 1.3);
  });
}

let wakeLock = null;
let askingLock = false;
async function keepAwake() {
  const wanted = () => showing('focus') && !document.hidden && state.timer?.paused === null;
  if (!wanted()) {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  } else if (navigator.wakeLock && !askingLock && (!wakeLock || wakeLock.released)) {
    askingLock = true;
    wakeLock = await navigator.wakeLock.request('screen').catch(() => null); // refused on low battery, for example
    askingLock = false;
    if (!wanted()) keepAwake();
  }
}

function askHowItWent(task) {
  state.timer = null;
  save();
  autoStart = worked = true;
  swap(`#checkin/${task.id}`);
}

// Runs every half second and on every screen change. All it reads is the saved end time.
function drawTimer() {
  const task = timerTask();
  const onFocus = showing('focus');
  $('timerBar').hidden = !task || onFocus;
  if (!task) {
    $('timerNews').textContent = '';
    // The address is checked too: when a timer has just ended, the check-in is already on its way
    if (onFocus && location.hash === `#focus/${route.task.id}`) swap(`#task/${route.task.id}`);
    return;
  }
  const { timer } = state;
  const left = timeLeft(timer, Date.now());
  const up = left === 0;
  if (up && rang !== timer.endsAt) {
    rang = timer.endsAt;
    chime();
  }
  if (onFocus && up) return askHowItWent(task);
  if (onFocus) {
    $('focusTime').textContent = clock(left);
    $('night').style.setProperty('--gone', 1 - left / timer.total);
    const words = timer.paused === null ? '' : t('paused');
    if ($('focusState').textContent !== words) $('focusState').textContent = words;
    $('focusPause').textContent = timer.paused === null ? t('pause') : t('carryOn');
    return;
  }
  $('timerBar').href = `#focus/${task.id}`;
  $('timerBar').className = up ? 'up' : '';
  $('timerBar').textContent = up ? t('timeUp')
    : `${timer.paused === null ? t('timeLeft', { time: clock(left) }) : `${clock(left)} · ${t('paused')}`} · ${timer.step}`;
  const news = up ? t('timeUp') : '';
  if ($('timerNews').textContent !== news) $('timerNews').textContent = news;
}

$('focusPause').addEventListener('click', () => {
  if (!timerTask()) return;
  state.timer = (state.timer.paused === null ? pauseTimer : resumeTimer)(state.timer, Date.now());
  save();
  readyChime();
  drawTimer();
  keepAwake();
});
$('focusDone').addEventListener('click', () => askHowItWent(route.task));
$('focusStuck').addEventListener('click', () => {
  if (!timerTask()) return;
  if (state.timer.paused === null) state.timer = pauseTimer(state.timer, Date.now());
  save();
  autoHelp = true;
  location.hash = `#task/${route.task.id}`;
});
$('timerBar').addEventListener('click', readyChime);

/* ---------- screens ---------- */

function icon(name) {
  const span = el('span');
  span.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  return span.firstChild;
}

function button(label, run, { className = '', iconName } = {}) {
  const b = el('button', { type: 'button', className }, ...(iconName ? [icon(iconName)] : []), label);
  b.addEventListener('click', run);
  return b;
}

// While something is on its way: the button keeps its width, says what is happening and cannot be pressed.
function busy(button, words) {
  const label = button.querySelector('span:not(:has(svg))') || button;
  const before = label.textContent;
  button.style.minWidth = `${button.offsetWidth}px`;
  button.classList.add('loading');
  label.textContent = words;
  return () => {
    button.style.minWidth = '';
    button.classList.remove('loading');
    label.textContent = before;
  };
}

// The due date and progress of a task, side by side.
const facts = (task, ...more) => el('div', { className: 'facts' },
  el('span', { className: isLate(task) ? 'due late' : 'due', textContent: task.done ? t('finished') : dueText(task) }),
  el('span', { textContent: t('stepsDone', { done: task.steps.filter((s) => s.done).length, total: task.steps.length }) }), ...more);

const isLate = (task) => !task.done && !!task.deadline && daysTo(task.deadline) < 0;

const justAdded = new Set(); // new tasks drop into the list the first time they are shown
function taskRows(tasks, chosenTask) {
  return el('ul', { className: 'list' }, ...tasks.map((task, i) => {
    const done = task.steps.filter((s) => s.done).length;
    const mini = el('span', { className: 'mini' }, el('i', { innerHTML: AUTO }));
    mini.setAttribute('aria-hidden', 'true');
    mini.firstChild.style.setProperty('--far', done / task.steps.length);
    const link = el('a', { href: `#task/${task.id}` },
      el('span', {}, el('strong', { textContent: task.title }),
        el('small', { className: isLate(task) ? 'late' : '', textContent: task.done ? t('stepsDone', { done, total: task.steps.length }) : dueText(task) })),
      icon('next'), mini);
    if (!task.done && task.deadline && daysTo(task.deadline) < 1) mini.classList.add('restless');
    watch(mini);
    if (task === chosenTask) link.setAttribute('aria-current', 'page');
    const row = el('li', { className: justAdded.has(task.id) ? 'dropped' : '' }, link);
    row.style.setProperty('--i', Math.min(i, 8));
    row.dataset.colour = state.tasks.indexOf(task) % 3; // a task keeps its colour when the list changes
    return row;
  }));
}

const addButton = () => button(t('addTask'), openAdder, { className: 'main', iconName: 'plus' });

let notThese = null; // tasks turned down since "Pick one for me" was pressed, or null when it was not
function pickOne(turnedDown) {
  notThese = turnedDown;
  if (!pickTask(state.tasks, today(), notThese)) notThese = []; // every task was turned down, so start again
  renderToday();
  $('band').querySelector('.big').focus();
  $('band').scrollIntoView({ block: 'nearest' });
}
$('pickOne').addEventListener('click', () => pickOne([]));

function renderWins() {
  const days = lastSevenDays(state.wins, today());
  const week = days.reduce((sum, day) => sum + day.steps, 0);
  $('winsText').textContent = week ? `${t('winsToday', { count: days[6].steps })}. ${t('winsWeek', { count: week })}.` : t('winsNone');
  $('winsDays').hidden = $('recapOpen').hidden = !week;
  $('winsDays').replaceChildren(...days.map(({ date, steps }) => el('li', {},
    el('span', { className: steps ? 'day some' : 'day', textContent: steps || '' }),
    el('small', { textContent: weekday(new Date(date + 'T00:00'), 'short') }))));
}

let drawnFor; // the task the street on Today was last drawn for
function renderToday() {
  const hour = new Date().getHours();
  $('greeting').textContent = t(hour < 12 ? 'greetMorning' : hour < 17 ? 'greetAfternoon' : 'greetEvening');
  $('date').textContent = longDate();
  const picked = notThese && pickTask(state.tasks, today(), notThese);
  const next = picked ? picked.task : nextTask();
  const others = openTasks().filter((x) => x !== next);
  if (next) {
    $('which').replaceChildren(el('a', { href: `#task/${next.id}`, textContent: next.title }), facts(next));
    $('band').replaceChildren(
      el('p', { className: 'stop', textContent: t('nextUp') }),
      ...(picked ? [el('p', { className: 'why' }, t(picked.why, { date: next.deadline && niceDate(next.deadline) }),
        ...(picked.why === 'whyOnly' ? [] : [button(t('notThis'), () => pickOne([...notThese, next.id]))]))] : []),
      perch(el('h2', { className: 'big', tabIndex: -1, textContent: next.steps.find((s) => !s.done).text }), state.chaser),
      button(t('checkIn'), () => startCheckin(next), { className: 'main wide', iconName: 'mic' }),
      helpers(next, () => { autoHelp = true; location.hash = `#task/${next.id}`; }));
  } else {
    $('which').replaceChildren();
    $('band').replaceChildren(
      el('h2', { className: 'big', textContent: others.length ? t('nothingToday') : t('nothingWaiting') }),
      el('p', { textContent: others.length ? t('laterNote') : t('emptyNote') }),
      addButton());
  }
  const passed = new Set([...$('todayStreet').querySelectorAll('.stone.passed')].map((stone) => stone.dataset.key));
  const before = showing('today') && !$('today').hidden && drawnFor === next?.id ? places($('todayStreet')) : new Map();
  drawnFor = next?.id;
  $('todayStreet').replaceChildren(street(next?.steps));
  drawTodayBell();
  if (before.size) drive(before, $('todayStreet'), passed);
  if (others.length) document.querySelector('.todo').append($('quick')); else document.querySelector('.beside').prepend($('quick'));
  $('soonBox').hidden = !others.length;
  $('pickOne').hidden = !next || !others.length;
  $('soon').replaceChildren(taskRows(others.slice(0, 6)));
  if (others.length) driveOff($('soon'));
}

// The list beside a task shows the tasks of the same kind: open ones, or finished ones.
function renderList() {
  const finished = route.view === 'finished' || !!route.task?.done;
  const tasks = finished ? state.tasks.filter((x) => x.done).reverse() : openTasks();
  $('listTitle').textContent = t(finished ? 'finished' : 'myTasks');
  $('list').replaceChildren(tasks.length ? taskRows(tasks, route.task)
    : el('div', { className: 'stack empty' }, el('p', { textContent: t(finished ? 'noFinished' : 'emptyNote') }),
      addButton()));
  const finishedCount = state.tasks.filter((x) => x.done).length;
  if (!finished && finishedCount) $('list').append(el('a', { className: 'textlink', href: '#journey', textContent: t('recapFinished', { count: finishedCount }) }));
  foldAway();
  if (!finished && tasks.length) driveOff($('list'));
  $('nothingOpen').hidden = finished || !!route.task || !tasks.length;
}

// The home page takes someone who already has tasks straight back to theirs.
function showCarryOn() {
  const on = nextTask() || openTasks()[0];
  $('carryOn').hidden = !on;
  if (on) Object.assign($('carryOn').firstChild, { href: `#task/${on.id}`, textContent: t('continueTask', { title: on.title }) });
}

function renderJourney() {
  renderWins();
  drawJourney($('journey'), state.stamps, state.seen ?? 0, wide() ? 4 : 3);
  if (state.seen === state.stamps.length) return;
  state.seen = state.stamps.length;
  save();
}

// A deleted task folds away, and the ones below it move up.
let folding = null; // { task, at }
function foldAway() {
  if (!folding || !$('list').querySelector('li') || still()) return;
  const rows = [...$('list').querySelectorAll('li')];
  const ghost = taskRows([folding.task]).firstChild;
  ghost.inert = true;
  ghost.classList.add('ghost');
  const below = rows[folding.at];
  const list = $('list').firstChild;
  ghost.style.top = `${below ? below.offsetTop : rows.at(-1).offsetTop + rows.at(-1).offsetHeight + 12}px`;
  list.append(ghost);
  const by = ghost.offsetHeight + 12;
  ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scaleY(.1)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished.then(() => ghost.remove(), () => ghost.remove());
  rows.slice(folding.at).forEach((row) => row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3, .8, .3, 1)' }));
}

// A finished task drives off its road, once, the next time the open ones are shown.
let leaving = null;
function driveOff(box) {
  const task = leaving;
  const list = box.querySelector('.list');
  if (!task || !list || still()) return;
  leaving = null;
  const ghost = taskRows([task]).firstChild;
  ghost.inert = true;
  ghost.classList.add('off');
  ghost.setAttribute('aria-hidden', 'true');
  list.prepend(ghost);
  setTimeout(() => {
    const by = ghost.offsetHeight + 12;
    const rest = [...list.children].slice(1);
    ghost.remove();
    rest.forEach((row) => row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3, .8, .3, 1)' }));
  }, 1500);
}

function renderTask(task) {
  const replyOpen = $('taskBody').querySelector('.reply')?.open;
  const finishedOpen = $('taskBody').querySelector('.past')?.open;
  const current = task.steps.find((s) => !s.done);
  const row = (step) => {
    const i = task.steps.indexOf(step);
    const box = el('input', { type: 'checkbox', id: `step${i}`, checked: step.done, disabled: step.kind === 'email_reply' && !!task.replySentId });
    const label = el('label', {}, box, el('span', { className: step.done ? 'done' : '', textContent: step.text }));
    box.addEventListener('change', () => {
      tick(state, step, box.checked, today());
      task.done = task.steps.every((s) => s.done);
      save();
      if (step.done) label.classList.add('ticking');
      const from = visit;
      setTimeout(() => {
        if (from !== visit) return;
        update(task);
        if (showing('task', task)) ($('taskBody').querySelector('.now input') || $(`step${i}`))?.focus();
      }, step.done && !still() ? 220 : 0); // time to see the tick being drawn
    });
    return label;
  };
  const rows = (steps, className) => el('ul', { className }, ...steps.map((step) => el('li', {}, row(step))));
  const done = task.steps.filter((s) => s.done);
  const later = task.steps.filter((s) => !s.done && s !== current);

  const words = el('div', { className: 'words' }, el('h1', { textContent: task.title, tabIndex: -1 }), el('p', { textContent: task.summary }),
    facts(task, ...(!task.done ? [button(t('calendar'), () => openCalendar(task), { iconName: 'calendar', className: 'small' }), button(t('askFriend'), () => openFriend(task), { iconName: 'friends', className: 'small' })] : [])));
  if (!task.done && task.remindOn > today()) words.append(el('p', { textContent: t('remindOn', { date: niceDate(task.remindOn) }) }));
  const head = el('header', { className: 'scene' }, el('div', { className: 'sun', ariaHidden: 'true' }), words, street(task.steps));
  const body = [];

  if (current && !task.done) {
    const now = el('section', { className: 'now steps' }, el('h2', { className: 'vh', textContent: t('nowStep') }), perch(row(current), state.chaser),
      button(t('checkIn'), () => startCheckin(task), { className: 'main', iconName: 'mic' }),
      helpers(task, () => { if ($('help').querySelector('textarea')) $('help').querySelector('h2').focus(); else writeHelp(task, state.language); }, true), helpBox(task));
    body.push(now);
  }
  if (later.length) body.push(el('section', {}, el('h2', { textContent: t('laterSteps') }), rows(later, 'steps later')));
  if (task.done) body.push(rows(done, 'steps'));
  else if (done.length) {
    const past = el('details', { className: 'past' }, el('summary', { textContent: t('finishedSteps', { count: done.length }) }), rows(done, 'steps'));
    if (finishedOpen) past.open = true;
    body.push(past);
  }
  if (task.done) {
    body.push(button(t('notFinished'), () => {
      task.done = false;
      const step = task.steps.findLast((s) => s.kind !== 'email_reply' || !task.replySentId);
      if (step) tick(state, step, false, today()); else task.done = true;
      update();
    }));
  }
  if (task.draftReply || task.replySubject !== undefined) {
    const reply = replyEditor(task);
    if (replyOpen) reply.open = true;
    body.push(reply);
  }
  body.push(button(t('delete'), () => {
    if (!confirm(t('confirmDelete', { title: task.title }))) return;
    const back = task.done ? '#journey' : '#tasks';
    const fold = { task, at: (task.done ? state.tasks.filter((x) => x.done).reverse() : openTasks()).indexOf(task) };
    state.tasks = state.tasks.filter((x) => x !== task);
    folding = fold;
    setTimeout(() => { if (folding === fold) folding = null; }, 400);
    save();
    drawTimer();
    swap(back);
  }, { className: 'danger', iconName: 'trash' }));
  const passed = new Set([...$('taskBody').querySelectorAll('.stone.passed')].map((stone) => stone.dataset.key));
  const before = places($('taskBody')); // empty when the page has just been opened, so nothing moves then
  $('taskBody').replaceChildren(head, el('div', { className: 'fringe' }), el('div', { className: 'stack sheet' }, ...body));
  keepUp($('taskBody'));
  drive(before, $('taskBody'), passed);
}

let doneSay = '';
function renderDone(task) {
  $('doneTitle').textContent = t('doneTitle', { title: task.title });
  $('doneSay').textContent = doneSay || t('doneSay');
  doneSay = '';
  $('doneSteps').replaceChildren(...task.steps.map((s) => el('li', { className: 'ticked' }, el('span', { className: 'box' }, icon('check')), el('span', { textContent: s.text }))));
  const next = nextTask();
  drawStamp($('doneStamp'), state.stamps, task);
  $('doneNext').hidden = !next;
  $('doneNext').textContent = next ? t('nextTask', { title: next.title }) : '';
  $('done').querySelector('.rider').style.visibility = '';
  $('done').querySelector('.rider').replaceChildren(drawNote(t('answerDone'), { legs: false }));
  $('doneNext').onclick = () => startCheckin(next);
  $('doneFace').innerHTML = portrait(known(state.chaser));
}
// What happens after a task is finished.
function celebrate(task) {
  leaving = task;
  finale(stampArt(state.stamps.findIndex((stamp) => stamp.task === task.id)), $('doneStamp').querySelector('.cityStamp'), $('done').querySelector('.street'));
  setTimeout(() => react('finish'), still() ? 0 : 2800);
}

const showing = (view, task) => route.view === view && (!task || route.task === task);

// Saves and redraws. A task that has just been finished on its own page moves on to the done page.
function update(changed) {
  save();
  if (changed?.done && showing('task', changed)) return swap(`#done/${changed.id}`);
  redraw();
  drawTimer();
}

function redraw() {
  if (showing('today')) renderToday();
  if (['tasks', 'finished', 'task'].includes(route.view)) renderList();
  if (showing('task')) renderTask(route.task);
  if (showing('you')) renderYouNudges();
}

let dated = null; // the task in the calendar panel
const setPanelDate = () => {
  const date = $('calDate').value;
  $('calStatus').textContent = date && date < today() ? t('calPast') : '';
  turnTo($('calPad'), date, still());
};
function openCalendar(task) {
  dated = task;
  $('calTitle').textContent = t(task.deadline ? 'calTitle' : 'calAsk');
  $('calTask').textContent = task.title;
  $('calDate').min = today();
  $('calDate').value = task.deadline || '';
  $('calPad').replaceChildren();
  setPanelDate();
  $('calendar').showPopover();
  $(task.deadline ? 'calTitle' : 'calDate').focus();
}
async function addToCalendar(way) {
  const date = $('calDate').value, task = dated;
  if (!date || date < today()) {
    $('calStatus').textContent = t(date ? 'calPast' : 'calPick');
    return $('calDate').focus();
  }
  const step = task.steps.find((s) => !s.done)?.text || '';
  task.calendarCount = (task.calendarCount ?? -1) + 1;
  const moved = task.deadline !== date;
  task.deadline = date;
  if (moved) update(task); else save();
  if (!still()) { dropDate($('calPad')); await new Promise((done) => setTimeout(done, 640)); }
  if (way === 'google') follow(googleLink({ title: task.title, date, about: step }));
  else saveIcs(makeIcs({ id: task.id, title: task.title, date, about: [step, task.summary].filter(Boolean).join('\n\n'), sequence: task.calendarCount }));
  $('calStatus').textContent = t(way === 'google' ? 'calGoogleNote' : 'calSaved');
}
$('calDate').addEventListener('change', setPanelDate);
$('calAdd').addEventListener('click', () => addToCalendar('file'));
$('calGoogle').addEventListener('click', () => addToCalendar('google'));

/* ---------- ask a friend ---------- */

// Only the task's name and its date go in, the person can change every word, and nobody's contact is kept.
let friendWords = '';
function openFriend(task) {
  $('friendText').value = friendWords = t(task.deadline ? 'friendDue' : 'friendAsk', { task: task.title, date: task.deadline && niceDate(task.deadline) });
  $('friendStatus').textContent = '';
  $('friendShare').hidden = !navigator.share;
  $('friend').showPopover();
  $('friendTitle').focus();
  pullUp($('friend').querySelector('.pair'));
}
const friendNote = () => {
  const text = $('friendText').value.trim();
  if (!text) { $('friendText').value = friendWords; $('friendText').focus(); } // an empty note gets its first words back
  return text;
};
$('friendChat').addEventListener('click', async () => {
  const text = friendNote();
  if (!text) return;
  $('friendStatus').textContent = t('pickInWhatsapp');
  if (!still()) { setOff($('friend').querySelector('.pair')); await new Promise((done) => setTimeout(done, 620)); }
  follow(whatsappLink(text));
});
$('friendShare').addEventListener('click', async () => {
  const text = friendNote();
  if (!text) return;
  try { await navigator.share({ text }); setOff($('friend').querySelector('.pair')); } catch (err) {
    if (err.name !== 'AbortError') $('friendStatus').textContent = t('shareFailed');
  }
});
$('friendCopy').addEventListener('click', async () => {
  const text = friendNote();
  if (!text) return;
  try { await navigator.clipboard.writeText(text); $('friendStatus').textContent = t('copied'); } catch {
    $('friendText').select();
    $('friendStatus').textContent = t('copyBlocked');
  }
});

/* ---------- add paperwork ---------- */

let chosen = null;
let reading = false;

function choose(file) {
  chosen = file || null;
  URL.revokeObjectURL($('preview').src);
  const photo = !!file && file.type !== 'application/pdf';
  $('preview').hidden = !photo;
  $('paperIcon').toggleAttribute('hidden', photo);
  $('paperIcon').innerHTML = `<use href="#i-${file ? 'file' : 'camera'}"/>`;
  if (photo) $('preview').src = URL.createObjectURL(file); else $('preview').removeAttribute('src');
  $('fileName').textContent = file ? file.name : t('paperHint');
  $('photoLabel').textContent = photo ? t('retake') : t('addPhoto');
}

const MB = 1024 * 1024;
const LONGEST = 2400; // pixels; still sharp enough to read small print

// Phone photos are often too big to upload. Small ones go through untouched.
async function shrinkPhoto(file) {
  // 'from-image' applies the phone's rotation, which would otherwise be lost
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!image) {
    if (file.size <= 3 * MB) return file;
    throw new Error(t('errPhotoOpen'));
  }
  const scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
  if (scale === 1 && file.size <= 2.5 * MB) return file;
  const canvas = el('canvas', { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error(t('errPhotoOpen'));
  return new File([blob], file.name, { type: 'image/jpeg' });
}

let picks = 0; // only the latest choice counts if two overlap
for (const id of ['photo', 'pdf']) {
  $(id).addEventListener('change', async () => {
    let file = $(id).files[0];
    $(id).value = ''; // so the same file can be chosen again
    if (!file) return;
    const pick = ++picks;
    $('addError').textContent = '';
    try {
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) throw new Error(t('errType'));
      const photo = file.type !== 'application/pdf';
      if (photo) {
        $('addButton').disabled = true;
        $('addStatus').textContent = t('photoReady');
        file = await shrinkPhoto(file);
        if (pick !== picks) return;
      }
      if (file.size > 3 * MB) {
        throw new Error(photo ? t('errPhotoBig') : t('errPdfBig'));
      }
      choose(file);
    } catch (err) {
      if (pick === picks) $('addError').textContent = err.message;
    } finally {
      if (pick === picks) {
        $('addButton').disabled = false;
        $('addStatus').textContent = '';
      }
    }
  });
}

$('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (reading) return;
  $('addError').textContent = '';
  if (!chosen) return void ($('addError').textContent = t('errFirst'));
  const file = chosen;
  const docLanguage = $('docLanguage').value;
  const controls = $('addForm').querySelectorAll('button, input, select');
  reading = true;
  controls.forEach((c) => (c.disabled = true));
  const rest = busy($('addButton'), t('reading'));
  $('progress').hidden = false;
  $('addStatus').textContent = t('readingDoc');
  try {
    const read = await api('/api/explain', { data: await toBase64(file), type: file.type, docLanguage, language: state.language });
    const steps = read.steps.length ? read.steps : [read.title];
    const taskSteps = steps.map((text) => ({ text, done: false }));
    if (read.draft_reply) taskSteps.push({ text: t('sendEmailStep'), kind: 'email_reply', done: false });
    const task = { id: crypto.randomUUID(), title: read.title, summary: read.summary, deadline: read.deadline,
      draftReply: read.draft_reply, ...(read.draft_reply && { replyTo: read.reply_to, replySubject: read.reply_subject || read.title, replyLanguage: docLanguage }),
      contact: { phone: findPhone(read.number_lines || '') || findPhone(read.summary), email: read.reply_to || '' },
      steps: taskSteps, remindOn: '', done: false, added: Date.now() };
    state.tasks.push(task);
    justAdded.add(task.id);
    choose(null);
    update();
    if (showing('add')) swap(`#task/${task.id}`);
  } catch (err) {
    $('addError').textContent = err.message;
  } finally {
    reading = false;
    rest();
    controls.forEach((c) => (c.disabled = false));
    $('progress').hidden = true;
    $('addStatus').textContent = '';
  }
});

/* ---------- check-in ---------- */

let visit = 0;          // goes up with every screen change, so late answers for an old screen are dropped
let autoStart = false;  // true when a button opened the check-in, so it may speak straight away
let worked = false;     // true when a timer opened the check-in, so it asks how the step went
let talking = false;    // true once the conversation has started
let lastSaid = '';
let askWhole = false;   // true while the question is "Is the whole task finished?"
let recorder = null;
let requestingMic = false;

function startCheckin(task) {
  autoStart = true;
  if (location.hash === `#checkin/${task.id}`) navigate(); else location.hash = `#checkin/${task.id}`;
}

function openCheckin(task) {
  talking = false;
  lastSaid = '';
  showWhole(false);
  $('checkBack').href = `#task/${task.id}`;
  $('checkTitle').textContent = task.title;
  $('checkDue').textContent = dueText(task);
  $('say').textContent = t('twoMinutes');
  $('heard').textContent = $('checkError').textContent = $('checkStatus').textContent = '';
  $('answer').value = '';
  $('micLabel').textContent = t('tapAnswer');
  $('answers').hidden = $('again').hidden = $('checkHome').hidden = $('checkHelp').hidden = true;
  $('start').hidden = false;
  $('start').textContent = t('startCheck');
  setBusy(false);
  $('checkin').classList.remove('thinking');
  if (autoStart) turn(worked ? { worked } : {});
  autoStart = worked = false;
}

const setBusy = (busy, except) => $('checkin').querySelectorAll('button, input').forEach((b) => {
  if (b !== except) b.disabled = busy;
});

function showWhole(on) {
  askWhole = on;
  $('wholeRow').hidden = !on;
  $('stepRow').hidden = on;
}

async function turn(input) {
  const { task } = route;
  const from = visit;
  talking = true;
  $('checkError').textContent = '';
  $('checkStatus').textContent = t('thinking');
  $('voice').pause();
  setBusy(true);
  $('checkin').classList.add('thinking');
  try {
    const r = await api('/api/checkin', { task, language: state.language, chaser: known(state.chaser), lastSaid, ...(askWhole && { whole: 'asked' }), ...input });
    if (from !== visit) return;
    lastSaid = r.say;
    showWhole(!!r.ask_whole);
    $('say').textContent = r.say;
    $('say').lang = state.language;
    $('heard').textContent = r.heard && (input.audio || input.typed) ? t('youSaid', { text: r.heard }) : '';
    $('again').hidden = !r.voice;
    $('again').lastChild.textContent = t('hearAgain');
    if (r.voice) {
      $('voice').src = `data:audio/mpeg;base64,${r.voice}`;
      $('voice').play().catch((err) => { // the words are on screen if the browser blocks sound
        if (err.name === 'NotAllowedError') $('again').lastChild.textContent = t('tapHear');
      });
    }
    applyAnswer(task, r);
  } catch (err) {
    if (from !== visit) return;
    $('checkError').textContent = err.message;
    if (!lastSaid) talking = false;
  } finally {
    if (from === visit) {
      $('checkin').classList.remove('thinking');
      $('checkStatus').textContent = '';
      setBusy(false);
    }
  }
}

function applyAnswer(task, { intent, remind_on, say }) {
  if (intent === 'step_done') {
    const step = task.steps.find((s) => !s.done);
    if (step) tick(state, step, true, today());
    task.done = task.steps.every((s) => s.done);
  } else if (intent === 'task_done') {
    task.steps.forEach((s) => tick(state, s, true, today()));
    task.done = true;
  }
  task.remindOn = intent === 'later' ? remind_on : '';
  save();
  drawTimer();
  if (task.done) {
    doneSay = say;
    return swap(`#done/${task.id}`);
  }
  if (intent === 'step_done') react('tick'); else if (intent !== 'task_done') react('excuse');
  const later = intent === 'later';
  const next = later && nextTask();
  $('answers').hidden = later;
  $('checkHome').hidden = !later;
  $('checkHelp').hidden = intent !== 'stuck';
  $('start').hidden = !next;
  if (next) $('start').textContent = t('nextTask', { title: next.title });
}

$('start').addEventListener('click', () => {
  if (!talking) return turn({});
  const next = nextTask();
  if (next) startCheckin(next);
});
$('checkHelp').addEventListener('click', () => {
  autoHelp = true;
  location.hash = `#task/${route.task.id}`;
});
$('again').addEventListener('click', () => {
  $('voice').currentTime = 0;
  $('voice').play().catch(() => {});
});

document.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => turn({ answer: b.dataset.answer, ...(b.dataset.whole && { whole: b.dataset.whole }) })));

$('typed').addEventListener('submit', (e) => {
  e.preventDefault();
  const answer = $('answer').value.trim();
  if (!answer) return;
  $('answer').value = '';
  turn({ answer, typed: true });
});

// The rings round the microphone grow with the real sound, so a person can see that they are heard.
function followLevel(stream, button, going) {
  if (still()) return;
  try {
    const listener = new AudioContext();
    const meter = listener.createAnalyser();
    meter.fftSize = 512;
    listener.createMediaStreamSource(stream).connect(meter);
    const wave = new Float32Array(meter.fftSize);
    let level = 0;
    const draw = () => {
      if (!going()) {
        button.style.removeProperty('--level');
        return void listener.close();
      }
      meter.getFloatTimeDomainData(wave);
      const loud = Math.min(1, Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length) * 6);
      level += (loud - level) * (loud > level ? .5 : .12); // quick to rise, slow to fall
      button.style.setProperty('--level', level.toFixed(3));
      requestAnimationFrame(draw);
    };
    draw();
  } catch {} // the recording matters, the rings do not
}

async function recordVoice(button, onAudio, onError, onFinish = () => {}) {
  if (recorder || requestingMic) return;
  requestingMic = true;
  const from = visit;
  const text = button.querySelector('[data-label]') || button;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (from !== visit) {
      stream.getTracks().forEach((track) => track.stop());
      return onFinish();
    }
    const instance = new MediaRecorder(stream);
    const label = text.textContent;
    const parts = [];
    instance.ondataavailable = (e) => parts.push(e.data);
    const limit = setTimeout(() => { if (instance.state === 'recording') instance.stop(); }, 25000);
    instance.onstop = async () => {
      clearTimeout(limit);
      stream.getTracks().forEach((track) => track.stop());
      recorder = null;
      text.textContent = label;
      button.classList.remove('recording');
      document.body.classList.remove('listening');
      try {
        const audioType = instance.mimeType;
        await onAudio({ audio: await toBase64(new Blob(parts, { type: audioType })), audioType });
      } catch (err) {
        onError(err);
      } finally {
        onFinish();
      }
    };
    instance.start();
    recorder = { button, instance };
    followLevel(stream, button, () => recorder?.instance === instance);
    text.textContent = t('stopRecording');
    button.classList.add('recording');
    document.body.classList.add('listening');
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    onError(new Error(t('errMic')));
    onFinish();
  } finally {
    requestingMic = false;
  }
}

$('mic').addEventListener('click', () => {
  if (recorder?.button === $('mic')) return recorder.instance.stop();
  if (recorder || requestingMic) return;
  $('checkError').textContent = '';
  $('voice').pause();
  const from = visit;
  setBusy(true, $('mic'));
  recordVoice($('mic'), (audio) => {
    if (from === visit) return turn(audio);
  }, (error) => { if (from === visit) $('checkError').textContent = error.message; }, () => {
    if (from === visit) setBusy(false);
  });
});

/* ---------- choose your chaser ---------- */

let chaserBefore = '';
function chooseChaser(name) {
  state.chaser = name;
  save();
  seat(name);
  dress(name);
  $('checkFace').innerHTML = portrait(name);
  document.querySelectorAll('button.who').forEach((b) => badge(b, name));
}

// The home page has its own copy of the three faces, so both are drawn again after a change of language or chaser.
function showChaser() {
  const name = known(state.chaser);
  seat(name);
  $('checkFace').innerHTML = portrait(name);
  document.querySelectorAll('button.who').forEach((b) => badge(b, name));
  chooser($('homeChasers'), name, state.language, chooseChaser);
  chooser($('youChasers'), name, state.language, chooseChaser);
}
document.querySelectorAll('button.who').forEach((b) => b.addEventListener('click', () => {
  $('voice').pause();
  chaserBefore = known(state.chaser);
  chooser($('chasers').children[1], chaserBefore, state.language, chooseChaser);
  $('chasers').showPopover();
  $('chasers').querySelector('input:checked').focus();
}));
$('chasers').addEventListener('toggle', (e) => {
  if (e.newState === 'open') return;
  hush();
  if (known(state.chaser) === chaserBefore) return;
  showChaser();
  if (showing('checkin') && !$('answers').hidden) turn({}); // the new one asks again, in their own voice
});

setUp({
  api, record: recordVoice, language: () => state.language, chaser: () => known(state.chaser),
  stop: (mic) => recorder?.button === mic && (recorder.instance.stop(), true),
  startTwo: (task, tiny) => stayWith(task, 2, tiny),
  tomorrow: (task) => {
    task.remindOn = new Date(Date.now() + 86400000).toLocaleDateString('en-CA');
    save();
    redraw();
  },
});

setUpRing({
  api, language: () => state.language, chaser: () => known(state.chaser), care: openCare, checkin: startCheckin, due: dueText,
  visitor,
  tick: (task, words) => {
    const step = task.steps.find((s) => !s.done);
    if (step?.text !== words) return;
    tick(state, step, true, today());
    task.done = task.steps.every((s) => s.done);
    if (task.done && !showing('task', task)) { save(); location.hash = `#done/${task.id}`; } else update(task);
  },
  book: (task, at) => { state.ring = { id: task.id, at }; update(); },
  remind: (task, date) => { task.remindOn = date; update(); },
});
setUpPractice({
  api, record: recordVoice, language: () => state.language, chaser: () => known(state.chaser), care: openCare,
  stop: (mic) => recorder?.button === mic && (recorder.instance.stop(), true),
  callRow: (task, box, close) => sendRow(task, { kind: 'call', box, opened: {}, onYes: () => {
    close();
    tick(state, task.steps.find((s) => !s.done), true, today());
    task.done = task.steps.every((s) => s.done);
    update(task);
  } }),
});

setUpRecap({ api, week: () => weekOf(state, today()), language: () => state.language, chaser: () => known(state.chaser) });
$('recapOpen').addEventListener('click', openRecap);

/* ---------- nudges when Chaser is closed ---------- */

let justTurnedOff = false;
let ringBell = false;
let installPrompt = null;

nudges = setUpNudges({
  api,
  state,
  save,
  visitor,
  update: () => {
    if (showing('you')) renderYouNudges();
    updateNudgeRow();
    if (showing('today')) drawTodayBell();
  },
});

function nudgeRow(task) {
  if (nudges.isOn()) {
    const next = nudges.nextFor(task.id);
    let text;
    if (next) {
      const d = new Date(next);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      text = t('nudgeNext', { date: niceDate(ymd), time: niceTime(next) });
    } else {
      text = t('nudgeNoDate');
    }
    return el('p', { className: 'booked nudge-slot' }, icon('bell'), el('span', { textContent: text }));
  }
  if (!nudges.isAvailable()) return el('span', { className: 'nudge-slot', hidden: true });
  return button(t('nudgeMe'), openNudge, { iconName: 'bell', className: 'nudgeme nudge-slot' });
}

function updateNudgeRow() {
  const slot = $('taskBody').querySelector('.nudge-slot');
  if (slot && showing('task') && !route.task.done) slot.replaceWith(nudgeRow(route.task));
}

function drawTodayBell() {
  const auto = $('todayStreet').querySelector('.auto');
  if (!auto) return;
  const existing = auto.querySelector('.auto-bell');
  if (!nudges.isOn()) {
    existing?.remove();
    return;
  }
  let bell = existing;
  if (!bell) {
    bell = el('span', { className: 'auto-bell', innerHTML: '<svg class="icon" aria-hidden="true"><use href="#i-bell"/></svg>' });
    bell.setAttribute('aria-hidden', 'true');
    auto.append(bell);
  }
  if (ringBell) {
    ringBell = false;
    if (!still()) {
      bell.classList.remove('ring');
      void bell.offsetWidth;
      bell.classList.add('ring');
    }
  }
}

function openNudge() {
  $('nudgeHide').checked = nudges.isHide();
  $('nudgeStatus').textContent = '';
  const iphone = nudges.isIphoneTab();
  const supported = nudges.isSupported();
  $('nudgeIphone').hidden = !iphone;
  if (iphone) {
    $('nudgeTurnOn').hidden = true;
  } else if (!supported) {
    $('nudgeTurnOn').hidden = true;
    $('nudgeStatus').textContent = t('nudgeUnsupported');
  } else {
    $('nudgeTurnOn').hidden = nudges.isOn();
    if (nudges.isOn()) $('nudgeStatus').textContent = t('nudgeReady');
    else if (Notification.permission === 'denied') $('nudgeStatus').textContent = t('nudgeRefused');
    else if (nudges.getBlocked()) $('nudgeStatus').textContent = nudges.getBlocked();
  }
  $('nudge').showPopover();
  $('nudgeTitle').focus();
}

function renderYouNudges() {
  const section = $('youNudges');
  const body = $('youNudgeBody');
  if (nudges.isOn()) {
    section.hidden = false;
    const existing = body.querySelector('input[type=checkbox]');
    if (existing) {
      existing.checked = nudges.isHide();
      body.querySelector('p').textContent = t('nudgeIsOn');
      body.querySelector('label span').textContent = t('nudgeHide');
      body.querySelector('button').textContent = t('nudgeOff');
      return;
    }
    const hideBox = el('input', { type: 'checkbox', checked: nudges.isHide() });
    hideBox.addEventListener('change', () => {
      nudges.setHide(hideBox.checked);
      $('nudgeHide').checked = hideBox.checked;
    });
    const hideLabel = el('label', { className: 'switch' }, hideBox, el('span', { textContent: t('nudgeHide') }));
    const off = button(t('nudgeOff'), async () => {
      off.disabled = true;
      await nudges.turnOff();
      justTurnedOff = true;
      renderYouNudges();
    });
    body.replaceChildren(el('p', { textContent: t('nudgeIsOn') }), hideLabel, off);
    return;
  }
  const statusText = justTurnedOff ? t('nudgeIsOff') : nudges.getBlocked();
  const available = nudges.isAvailable();
  if (!available && !statusText) {
    section.hidden = true;
    body.replaceChildren();
    return;
  }
  section.hidden = false;
  const items = [];
  if (statusText) {
    const status = el('p', { className: 'status', textContent: statusText });
    status.setAttribute('role', 'status');
    items.push(status);
  }
  if (available) items.push(button(t('nudgeMe'), openNudge, { iconName: 'bell', className: 'nudgeme' }));
  body.replaceChildren(...items);
}

$('nudgeHide').addEventListener('change', () => nudges.setHide($('nudgeHide').checked));
let turningOn = false;
$('nudgeTurnOn').addEventListener('click', async () => {
  if (turningOn) return;
  turningOn = true;
  $('nudgeStatus').textContent = t('nudgeTurning'); // a new browser can take half a minute
  const res = await nudges.turnOn().finally(() => { turningOn = false; });
  $('nudgeStatus').textContent = '';
  if (res.ok) {
    justTurnedOff = false;
    ringBell = true;
    $('nudgeTurnOn').hidden = true;
    $('nudgeStatus').textContent = res.error || t('nudgeReady');
    updateNudgeRow();
    if (showing('you')) renderYouNudges();
    if (showing('today')) drawTodayBell();
  } else if (res.reason === 'iphone') {
    $('nudgeIphone').hidden = false;
    $('nudgeTurnOn').hidden = true;
  } else if (res.reason === 'unsupported') {
    $('nudgeTurnOn').hidden = true;
    $('nudgeStatus').textContent = t('nudgeUnsupported');
  } else if (res.reason === 'refused') {
    $('nudgeStatus').textContent = t('nudgeRefused');
  } else if (res.reason === 'unavailable' || res.reason === 'failed') {
    $('nudgeStatus').textContent = t('errWrong');
  }
});

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('installApp').hidden = false;
});
$('installApp').addEventListener('click', async () => {
  if (!installPrompt) return;
  const event = installPrompt;
  installPrompt = null;
  $('installApp').hidden = true;
  try { await event.prompt(); } catch {}
});
addEventListener('appinstalled', () => {
  installPrompt = null;
  $('installApp').hidden = true;
});

/* ---------- add a task: one sheet, three ways ---------- */

let sample = '';       // words to turn into tasks as soon as the page for it opens
let speakNow = false;  // true when the person has already asked to speak
function openAdder(e, typing = false) {
  $('adderText').value = '';
  $('adder').showPopover();
  $(typing ? 'adderText' : 'adderTitle').focus();
}
function openWay(way) {
  if (way === 'type') return openAdder(null, true);
  $('adder').hidePopover();
  if (way === 'photo') return void (location.hash = '#add');
  speakNow = true;
  if (showing('speak')) navigate(); else location.hash = '#speak';
}
document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', openAdder));
document.querySelectorAll('[data-way]').forEach((b) => b.addEventListener('click', () => openWay(b.dataset.way)));
$('adderForm').addEventListener('submit', (e) => {
  e.preventDefault();
  sample = $('adderText').value.trim();
  if (!sample) return $('adderText').focus();
  $('adder').hidePopover();
  if (showing('speak')) navigate(); else location.hash = '#speak';
});
// On a phone the menu makes room for the keyboard.
const writes = (e) => e.target.matches('input:not([type=checkbox], [type=radio], [type=file], [type=date]), textarea') && matchMedia('(pointer: coarse)').matches;
addEventListener('focusin', (e) => document.body.classList.toggle('typing', writes(e)));
addEventListener('focusout', () => document.body.classList.remove('typing'));

/* ---------- say your tasks ---------- */

function openSpeak() {
  $('speakTitle').textContent = t('speakTitle');
  $('speakHeard').textContent = $('speakStatus').textContent = $('speakError').textContent = $('speakText').value = '';
  $('speakList').replaceChildren();
  $('speakResults').hidden = $('speakProgress').hidden = true;
  $('speakAsk').hidden = false;
  speakBusy(false);
}

const speakBusy = (busy, except) => $('speakAsk').querySelectorAll('button, textarea').forEach((c) => {
  if (c !== except) c.disabled = busy;
});

function foundTask(task) {
  const add = el('input', { type: 'checkbox', name: 'add', checked: true });
  const title = el('input', { name: 'title', value: task.title, maxLength: 100 });
  const date = el('input', { type: 'date', name: 'deadline', value: task.deadline });
  const item = el('li', {}, el('label', { className: 'pick' }, add, t('addThis')), el('label', {}, t('taskName'), title),
    el('label', {}, t('dueDate'), date), el('ul', {}, ...task.steps.map((textContent) => el('li', { textContent }))));
  item.read = () => add.checked && { ...task, title: title.value.trim(), deadline: date.value };
  return item;
}

async function capture(input) {
  const from = visit;
  $('speakError').textContent = $('speakHeard').textContent = '';
  $('speakStatus').textContent = t('finding');
  $('speakProgress').hidden = false;
  speakBusy(true);
  const rest = busy($('findButton'), t('thinking'));
  const showHeard = (heard) => { $('speakHeard').textContent = heard ? t('youSaid', { text: heard }) : ''; };
  try {
    const { heard, tasks } = await api('/api/capture', { language: state.language, ...input });
    if (from !== visit) return;
    showHeard(heard);
    $('speakList').replaceChildren(...tasks.map(foundTask));
    $('speakTitle').textContent = tasks.length === 1 ? t('foundOne') : t('foundMany', { count: tasks.length });
    $('speakAsk').hidden = true;
    $('speakResults').hidden = false;
    $('speakTitle').focus();
  } catch (err) {
    if (from !== visit) return;
    showHeard(err.heard);
    $('speakError').textContent = err.message;
  } finally {
    rest();
    if (from === visit) {
      $('speakStatus').textContent = '';
      $('speakProgress').hidden = true;
      speakBusy(false);
    }
  }
}

$('speakMic').addEventListener('click', () => {
  if (recorder?.button === $('speakMic')) return recorder.instance.stop();
  if (recorder || requestingMic) return;
  const from = visit;
  $('speakError').textContent = $('speakHeard').textContent = '';
  $('speakStatus').textContent = t('listening');
  speakBusy(true, $('speakMic'));
  recordVoice($('speakMic'), (audio) => {
    if (from === visit) return capture(audio);
  }, (error) => { if (from === visit) $('speakError').textContent = error.message; }, () => {
    if (from !== visit) return;
    $('speakStatus').textContent = '';
    speakBusy(false);
  });
});

$('speakForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const said = $('speakText').value.trim();
  if (said) capture({ said }); else $('speakError').textContent = t('errSay');
});

$('speakAgain').addEventListener('click', () => {
  openSpeak();
  $('speakTitle').focus();
});

$('speakResults').addEventListener('submit', (e) => {
  e.preventDefault();
  const picked = [...$('speakList').children].map((item) => item.read()).filter(Boolean);
  $('speakError').textContent = !picked.length ? t('errTick')
    : picked.some((task) => !task.title) ? t('errName') : '';
  if ($('speakError').textContent) return;
  state.tasks.push(...picked.map(({ title, summary, deadline, steps }) => ({ id: crypto.randomUUID(), title, summary, deadline,
    draftReply: '', steps: steps.map((text) => ({ text, done: false })), remindOn: '', done: false, added: Date.now() })));
  state.tasks.slice(-picked.length).forEach((task) => justAdded.add(task.id));
  save();
  swap('#today');
});

// A sample task goes straight to its steps. They are saved only if the person adds them.
document.querySelectorAll('[data-say]').forEach((link) => link.addEventListener('click', (e) => {
  if (!showing('speak')) return void (sample = t(link.dataset.say));
  e.preventDefault(); // already on the page that does it
  if ($('speakText').disabled) return;
  $('speakText').value = t(link.dataset.say);
  capture({ said: $('speakText').value });
}));

/* ---------- start ---------- */

const TITLES = { about: 'aboutTitle', today: 'navToday', tasks: 'myTasks', finished: 'journeyTitle', you: 'navYou', add: 'addPaper', speak: 'sayTasks' };
const setTitle = () => { document.title = `${route.task ? route.task.title : t(TITLES[route.view])} · Chaser`; };
let route = {};

// The page a person came from is kept with each page. A Back link to it goes back, so the browser's Back button never loops.
let last = location.hash;
let kept = null;
function swap(hash) {
  kept = history.state?.from ?? '';
  location.replace(hash);
}
function remember() {
  if (!history.state) history.replaceState({ from: kept ?? last }, '');
  kept = null;
  last = location.hash;
}
document.addEventListener('click', (e) => {
  const back = e.target.closest?.('a.back');
  if (!back || back.hash !== history.state?.from || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  history.back();
});
let arrival = 0;

function markPlace() {
  const { view, task } = route;
  const place = task ? (task.done ? 'journey' : 'tasks') : view === 'finished' ? 'journey' : view;
  document.querySelectorAll('#nav a').forEach((link) => {
    const here = link.hash === `#${place}`;
    if (here) link.setAttribute('aria-current', task ? 'true' : 'page'); else link.removeAttribute('aria-current');
  });
}

const wide = () => matchMedia('(min-width: 900px)').matches; // the list and the task are side by side
const LISTS = ['tasks', 'finished', 'task'];
let inTicketTransition = false;
function navigate() {
  remember();
  let [name, id] = location.hash.slice(1).split('/');
  const rawName = name;
  if (name === 'journey') name = 'finished'; // its address in older links
  if (name === 'tasks' && wide() && openTasks().length) [name, id] = ['task', openTasks()[0].id]; // there is room to open the first one too
  const view = name || (state.tasks.length ? 'today' : 'about');
  const needsTask = ['task', 'checkin', 'done', 'focus'].includes(view);
  const task = needsTask ? state.tasks.find((x) => x.id === id) : undefined;
  if (needsTask ? !task : !TITLES[view]) return swap('#today');
  if (view === 'checkin' && task.done) return swap(`#task/${id}`);
  if (view === 'done' && !task.done) return swap(`#task/${id}`);
  if (view === 'focus' && timerTask() !== task) return swap(`#task/${id}`);

  const first = !route.view;
  const prevPlace = route.task ? (route.task.done ? 'finished' : 'tasks') : route.view;
  const nextPlace = rawName === 'journey' ? 'finished' : rawName;
  const arriving = !LISTS.includes(route.view) && LISTS.includes(view) || view === 'today' && route.view !== 'today';
  const enteringToday = view === 'today' && route.view !== 'today';
  const samePage = view === 'about' && route.view === 'about';
  if (view !== 'you') justTurnedOff = false;
  if (enteringToday) ringBell = true;
  visit++;
  if (recorder) recorder.instance.stop();
  replyAudio.pause();
  hush();
  document.querySelectorAll(':is(.panel, #practice, #ring):popover-open').forEach((panel) => panel.hidePopover());
  if (view !== 'done') $('voice').pause(); // the congratulation may finish on the done page
  endGuide();
  notThese = null;
  $('taskBody').replaceChildren(); // drops an unsent reply form, so nothing can be approved off screen
  const fresh = view === 'today' ? state.tasks.filter((x) => justAdded.has(x.id)) : [];
  route = { view, task };
  if (!first && !inTicketTransition) wipe(prevPlace, nextPlace);
  drawSky();

  redraw();
  document.body.classList.toggle('arriving', arriving); // tickets come in one after another, once a visit
  clearTimeout(arrival);
  if (arriving) arrival = setTimeout(() => document.body.classList.remove('arriving'), 1000);
  if (view !== 'add') justAdded.clear();
  if (view === 'done') renderDone(task);
  $('journey').hidden = view !== 'finished';
  if (view === 'speak') openSpeak();
  if (view === 'about') { // answering by voice needs a task to talk about
    const next = nextTask();
    $('howVoice').href = next ? `#checkin/${next.id}` : '#speak';
    showCarryOn();
  }
  if (view === 'focus') {
    $('focusStep').textContent = state.timer.tiny || state.timer.step;
    $('focusBack').href = `#task/${id}`;
  }
  if (view === 'task') $('task').querySelector('.back').href = task.done ? '#journey' : '#tasks';
  const lists = LISTS.includes(view); // on a laptop the list stays beside the task
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id === 'tasks' ? !lists : v.id !== view));
  if (!lists) $('nothingOpen').hidden = true;
  document.body.dataset.view = view;
  if (view === 'finished') renderJourney(); // measured, so it has to be on the page first
  setTitle();
  markPlace();
  const section = view === 'about' && ['how', 'languages', 'privacy'].includes(id) ? $(id) : null;
  if (section) {
    section.scrollIntoView({ behavior: samePage && !still() ? 'smooth' : 'auto' });
    if (!first) section.querySelector('h2').focus({ preventScroll: true });
  } else if (!first) {
    scrollTo(0, 0);
    $(view === 'finished' ? 'journey' : view).querySelector('h1').focus({ preventScroll: true });
  }
  if (view === 'checkin') openCheckin(task);
  if (view === 'done' && !first) celebrate(task);
  if (view === 'today') keepUp($('todayStreet'));
  if (view === 'task' || view === 'you') nudges.ensureKey();
  if (view === 'about') { retell(); redrawTrip(); goHome(state.chaser); }
  if (view === 'about' && !samePage && !section) openHome();
  if (fresh.length) catchNote($('todayStreet').firstChild, fresh.at(-1).title);
  drawTimer();
  keepAwake();
  const startHelp = autoHelp;
  autoHelp = false;
  if (startHelp && view === 'task' && $('help')) {
    if (!$('help').querySelector('textarea')) writeHelp(task, state.language);
    $('help').scrollIntoView({ block: 'center' });
  }
  const say = sample;
  sample = '';
  if (view === 'speak' && say) {
    $('speakText').value = say;
    capture({ said: say });
  } else if (view === 'speak' && speakNow) $('speakMic').click();
  speakNow = false;
  if (view === 'today' && !state.guided) {
    state.guided = true;
    save();
    startGuide();
  }
}
$('guideAgain').addEventListener('click', startGuide);

// N: add a task. /: the task list. Esc: back. None of them while someone is typing.
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
  if (e.key === 'Escape' && guiding()) return endGuide();
  if (e.target.closest?.('input:not([type=checkbox]), textarea, select, [contenteditable]') || document.querySelector(':popover-open')) return; // Esc only closes an open panel
  if (e.key === 'n' || e.key === 'N') openAdder();
  else if (e.key === '/') {
    location.hash = '#tasks';
    setTimeout(() => $('list').querySelector('a')?.focus(), 50);
  } else if (e.key === 'Escape' && !['about', 'today'].includes(route.view)) {
    const back = $(route.view)?.querySelector('.back');
    location.hash = back && back.hash !== location.hash ? back.hash : '#today';
  } else return;
  e.preventDefault();
});

for (const id of ['language', 'youLanguage', 'docLanguage', 'explainLanguage']) {
  $(id).append(...Object.entries(LANGUAGES).map(([value, name]) => el('option', { value, textContent: name })));
  dropdown($(id));
}
$('languageList').append(...Object.entries(LANGUAGES).map(([lang, name]) => {
  const choose = el('button', { type: 'button', lang, textContent: name });
  choose.addEventListener('click', async () => {
    if (await setLanguage(lang)) location.hash = '#today';
  });
  return el('li', {}, choose);
}));
const pickers = [$('language'), $('youLanguage'), $('explainLanguage')];

function showLanguage() {
  document.documentElement.lang = state.language;
  pickers.forEach((picker) => (picker.value = state.language));
  fillPage(document);
  [...pickers, $('docLanguage')].forEach(showChoice);
  $('languageList').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.lang === state.language));
  const english = state.language === 'en-IN'; // English readers see it in Hindi, with the meaning below
  $('bubbleSay').textContent = english ? 'बिजली का बिल 31 दिसंबर तक भरना है। क्या अभी बिल निकाल लें?' : t('exSay');
  $('bubbleSay').lang = english ? 'hi' : state.language;
  $('bubbleMeaning').textContent = english ? `“${t('exSay')}”` : '';
  $('replySay').textContent = english ? 'हाँ, निकाल लिया।' : t('exReply');
  $('replySay').lang = english ? 'hi' : state.language;
  $('replyMeaning').textContent = english ? `“${t('exReply')}”` : '';
  drawRunners();
  showChaser();
  if (chosen) $('fileName').textContent = chosen.name;
  if (chosen && chosen.type !== 'application/pdf') $('photoLabel').textContent = t('retake');
}

function drawRunners() {
  document.querySelectorAll('.runner').forEach((link) => {
    link.querySelector('.dodge').replaceChildren(drawNote(t(link.dataset.say), { colour: link.dataset.colour }));
  });
  document.querySelector('.prey').replaceChildren(drawNote(t('quickBill'), { colour: '#fff' }));
  document.querySelectorAll('[data-art=loaded]').forEach((box) => box.replaceChildren(
    ...['exBank', 'quickBill', 'quickReply'].map((key, i) => el('div', { className: 'rider' }, drawNote(t(key), { colour: ['#fff', '#8fe0ff', '#ffb3cf'][i], legs: false }))),
    el('div', { className: 'auto', innerHTML: AUTO })));
}

async function setLanguage(language) {
  if (!await loadLanguage(language)) return false;
  state.language = language;
  save();
  $('addError').textContent = '';
  showLanguage();
  setTitle();
  if (showing('finished')) renderJourney();
  if (showing('about')) { showCarryOn(); redrawTrip(); }
  if (!showing('task')) redraw(); // a half-written reply or draft stays as it is
  else updateNudgeRow();
  $('savedNote').textContent = state.tasks.length ? t('savedNote') : '';
  drawTimer();
  return true;
}
pickers.forEach((picker) => picker.addEventListener('change', () => setLanguage(picker.value)));

document.querySelectorAll('[data-art=auto]').forEach((box) => (box.innerHTML = AUTO));
document.querySelectorAll('[data-art=world]').forEach((box) => { box.outerHTML = WORLD; });
document.querySelectorAll('#about .street, #done .street, .chat').forEach(watch);
document.querySelector('.prize').innerHTML = stampArt(0);
setUpMotion(state, save, () => { if (!showing('task') && !showing('checkin')) redraw(); if (showing('about')) retell(); redrawTrip(); });
setUpTrip();
const speaking = (id) => () => [...document.querySelectorAll(`${id} .portrait`)];
lipSync($('voice'), speaking(':is(#checkFace, #doneFace)'));
lipSync(replyAudio, () => [...document.querySelectorAll('.mascot .portrait')]);
lipSync($('excuseVoice'), speaking('#excuseFace'));
lipSync($('practiceVoice'), speaking('#practiceFace'));
lipSync($('recapVoice'), speaking('#recapFace'));
lipSync(sampleVoice, () => [...document.querySelectorAll('.faces input:checked + .portrait')]);
await loadLanguage(state.language);
showLanguage();
if (nudges.isOn()) {
  nudges.ensureKey();
  nudges.refreshCache().then(() => { updateNudgeRow(); });
  nudges.plan();
}
document.fonts.ready.then(drawRunners); // the writing is measured, so it is drawn again in the real typeface
onResize(() => { if (showing('today')) renderToday(); if (showing('finished')) renderJourney(); });
// While a ticket grows, the browser shows a picture of the page. A tap then ends the movement and still counts.
let growing = null;
addEventListener('pointerdown', () => {
  if (!growing) return;
  growing.skipTransition();
  addEventListener('click', (tap) => {
    if (tap.target === document.documentElement) document.elementFromPoint(tap.clientX, tap.clientY)?.closest('a, button, label, input')?.click();
  }, { once: true });
});

// Where the browser can, a ticket grows into its task and shrinks back again. Elsewhere the page just changes.
addEventListener('hashchange', () => {
  const [name, id] = location.hash.slice(1).split('/');
  const between = (from, to) => from === 'task' && ['tasks', 'finished'].includes(to);
  const opening = LISTS.includes(route.view) && name === 'task' && route.task?.id !== id;
  if (!document.startViewTransition || still() || document.hidden || !(opening || between(route.view, name))) return navigate();
  const ticket = (which) => document.querySelector(`#list a[href="#task/${which}"]`);
  const before = opening ? ticket(id) : document.querySelector('#taskBody .scene');
  const left = route.task?.id;
  if (before) before.style.viewTransitionName = 'ticket';
  const change = document.startViewTransition(() => {
    if (before) before.style.viewTransitionName = '';
    inTicketTransition = true;
    try { navigate(); } finally { inTicketTransition = false; }
    const after = opening ? document.querySelector('#taskBody .scene') : ticket(left);
    if (after?.offsetParent) after.style.viewTransitionName = 'ticket';
    document.body.classList.remove('arriving');
  });
  growing = change;
  change.ready.catch(() => {}); // skipped, when the next tap comes first
  change.finished.finally(() => { if (growing === change) growing = null; });
  change.finished.finally(() => document.querySelectorAll('[style*=view-transition-name]').forEach((node) => (node.style.viewTransitionName = '')));
});
const quiet = () => document.body.classList.toggle('quiet', document.hidden);
document.addEventListener('visibilitychange', () => { drawTimer(); keepAwake(); quiet(); });
for (const [event, on] of [['playing', true], ['pause', false], ['ended', false]]) $('voice').addEventListener(event, () => $('checkin').classList.toggle('speaking', on));
setInterval(() => { drawTimer(); ringIfDue(); }, 500);
navigate();
