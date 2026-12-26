import { SEND_SCOPE, encodeReply, sendReply } from './gmail.mjs';
import { clock, pauseTimer, resumeTimer, startTimer, timeLeft } from './timer.mjs';

const $ = (id) => document.getElementById(id);
const LANGUAGES = { 'en-IN': 'English', 'hi-IN': 'हिन्दी', 'ta-IN': 'தமிழ்', 'te-IN': 'తెలుగు', 'kn-IN': 'ಕನ್ನಡ',
  'ml-IN': 'മലയാളം', 'mr-IN': 'मराठी', 'bn-IN': 'বাংলা', 'gu-IN': 'ગુજરાતી', 'pa-IN': 'ਪੰਜਾਬੀ' };

// Tasks live only in this browser.
const saved = JSON.parse(localStorage.getItem('chaser') || '{}');
const state = { language: saved.language || 'en-IN', tasks: saved.tasks || [], timer: saved.timer || null };
const save = () => localStorage.setItem('chaser', JSON.stringify(state));

const today = () => new Date().toLocaleDateString('en-CA');
const daysTo = (date) => Math.round((Date.parse(date) - Date.parse(today())) / 86400000);
const niceDate = (date) => new Date(date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function dueText(task) {
  if (!task.deadline) return 'No deadline';
  const n = daysTo(task.deadline);
  if (n < 0) return `${-n} day${n === -1 ? '' : 's'} overdue`;
  return n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due ${niceDate(task.deadline)}`;
}

const byDeadline = (a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999');
const openTasks = () => state.tasks.filter((t) => !t.done).sort(byDeadline);
const nextTask = () => openTasks().find((t) => !t.remindOn || t.remindOn <= today());

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function api(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Vercel's own errors, such as the firewall's, do not carry a message written for people
    const message = typeof out.error === 'string' && out.error ? out.error
      : res.status === 429 ? 'Too many requests. Wait ten minutes, then try again.'
      : 'Something went wrong. Try again.';
    throw Object.assign(new Error(message), { heard: out.heard });
  }
  return out;
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error('Could not open that file.'));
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
          return finish('Gmail send permission was not granted.');
        }
        gmailToken = result.access_token;
        gmailExpires = Date.now() + Number(result.expires_in) * 1000;
        finish('Gmail connected. Review your reply before sending.');
      },
      error_callback: () => finish('Gmail did not connect. Try again.'),
    });
    gmailConnect.requestAccessToken({ prompt: 'select_account' });
  } catch {
    finish('Gmail did not connect. Try again.');
  }
}

function markReplySent(task, messageId) {
  task.replySentId = messageId;
  let step = task.steps.find((item) => item.kind === 'email_reply');
  if (!step) {
    step = { text: 'Send email reply', kind: 'email_reply' };
    task.steps.push(step);
  }
  step.done = true;
  task.done = task.steps.every((item) => item.done);
  update(task);
}

/* ---------- email reply ---------- */

function replyEditor(task) {
  const to = el('input', { type: 'email', name: 'to', value: task.replyTo || '', required: true, maxLength: 254 });
  const subject = el('input', { name: 'subject', value: task.replySubject ?? task.title, required: true, maxLength: 160 });
  const message = el('textarea', { name: 'message', value: task.draftReply, required: true, maxLength: 2000 });
  const form = el('form', { className: 'fields' },
    el('label', {}, 'To', to), el('label', {}, 'Subject', subject), el('label', {}, 'Message', message));
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', () => {
    task.replyTo = to.value;
    task.replySubject = subject.value;
    task.draftReply = message.value;
    save();
  });
  const details = el('details', { className: 'reply', open: !!task.replySentId },
    el('summary', { textContent: task.replySentId ? 'Email reply sent' : 'Review email reply' }), form);
  if (task.replySentId) {
    form.querySelectorAll('input, textarea').forEach((field) => (field.readOnly = true));
    return details;
  }

  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const connect = el('button', { type: 'button', textContent: 'Connect Gmail', disabled: true });
  const send = el('button', { type: 'button', textContent: 'Send reply', className: 'main', disabled: true });
  const read = el('button', { type: 'button', textContent: 'Read reply aloud' });
  const approve = el('button', { type: 'button', textContent: 'Approve by voice', disabled: true });
  const heard = el('p', { className: 'status' });
  heard.setAttribute('role', 'status');
  form.append(el('div', { className: 'row' }, connect, read, approve, send), status, heard);
  gmailReady.then((clientId) => {
    if (!clientId) {
      status.textContent = 'Gmail sending is unavailable. You can copy the reply above.';
      return;
    }
    connect.disabled = send.disabled = approve.disabled = false;
    connect.addEventListener('click', () => connectGmail(clientId, status, connect));
  });

  const draft = () => ({ to: to.value.trim(), subject: subject.value.trim(), message: message.value });
  async function deliver(reply) {
    if (pendingReplies.has(task.id) || task.replySentId) return;
    if (!gmailToken || gmailExpires <= Date.now()) {
      status.textContent = 'Connect Gmail before sending.';
      return;
    }
    pendingReplies.add(task.id);
    const controls = form.querySelectorAll('input, textarea, button');
    controls.forEach((field) => (field.disabled = true));
    status.textContent = 'Sending reply…';
    try {
      const id = await sendReply(gmailToken, reply);
      if (!id) {
        gmailToken = '';
        status.textContent = 'Gmail access expired. Connect again, then send.';
        return;
      }
      task.replyTo = reply.to;
      task.replySubject = reply.subject;
      task.draftReply = reply.message;
      markReplySent(task, id);
    } catch (err) {
      status.textContent = err.message;
    } finally {
      pendingReplies.delete(task.id);
      controls.forEach((field) => (field.disabled = false));
    }
  }
  form.addEventListener('submit', (event) => {
    if (send.disabled || !form.reportValidity()) return;
    const reply = draft();
    try { encodeReply(reply); } catch (err) { status.textContent = err.message; return; }
    if (confirm('Send this reply to ' + reply.to + '?')) deliver(reply);
  });
  send.type = 'submit';

  read.addEventListener('click', async () => {
    if (recorder || requestingMic) return;
    heard.textContent = '';
    read.disabled = approve.disabled = true;
    $('voice').pause();
    replyAudio.pause();
    status.textContent = 'Preparing the audio preview…';
    try {
      const { voice } = await api('/api/reply-voice', {
        action: 'preview', message: message.value, language: task.replyLanguage || state.language,
      });
      if (!form.isConnected) return;
      replyAudio.src = 'data:audio/mpeg;base64,' + voice;
      await replyAudio.play();
      status.textContent = '';
    } catch (err) {
      status.textContent = 'Audio preview unavailable. ' + err.message;
    } finally {
      read.disabled = false;
      approve.disabled = send.disabled;
    }
  });

  approve.addEventListener('click', () => {
    if (recorder?.button === approve) return recorder.instance.stop();
    if (recorder || requestingMic || pendingReplies.has(task.id)) return;
    if (!gmailToken || gmailExpires <= Date.now()) {
      status.textContent = 'Connect Gmail before approving by voice.';
      return;
    }
    if (!form.reportValidity()) return;
    const reply = draft();
    try { encodeReply(reply); } catch (err) { status.textContent = err.message; return; }
    const approvingToken = gmailToken;
    heard.textContent = '';
    replyAudio.pause();
    $('voice').pause();
    const fields = [to, subject, message, connect, read, send];
    fields.forEach((field) => (field.disabled = true));
    status.textContent = 'Say “Send it” in English, then stop recording.';
    recordVoice(approve, async (audio) => {
      approve.disabled = true;
      const result = await api('/api/reply-voice', { action: 'approve', ...audio });
      if (!form.isConnected || !details.open) return;
      heard.textContent = result.heard ? 'You said: “' + result.heard + '”' : '';
      if (result.approved && approvingToken !== gmailToken) {
        status.textContent = 'The Gmail connection changed. Review and approve the reply again.';
        return;
      }
      if (result.approved) await deliver(reply);
      else status.textContent = 'Reply pending. Say “Send it” or use the Send reply button.';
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
const HELP_ASK = { message: 'Did you send it?', call: 'Did you make the call?', checklist: 'Is this step done?' };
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
    task.help = { step: step.text, kind, title, language, text: [body, list].filter(Boolean).join('\n\n').slice(0, 2000), edited: false };
    save();
  } catch (err) {
    problem = err.message;
  }
  helping = null;
  redraw();
  if (!showing('task', task) || !$('help')) return;
  $('help').querySelector('.error').textContent = problem;
  $('help').querySelector(problem ? 'button' : 'h2')?.focus();
}

function helpBox(task) {
  const step = task.steps.find((s) => !s.done);
  const help = task.help?.step === step.text ? task.help : null;
  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const error = el('p', { className: 'error' });
  error.setAttribute('role', 'alert');
  if (helping === task) {
    status.textContent = 'Working on it…';
    return el('section', { id: 'help', className: 'help' }, status, el('div', { className: 'progress' }), error);
  }
  if (!help) {
    return el('section', { id: 'help', className: 'stack' },
      button('Do part of it for me', () => writeHelp(task, state.language), { className: 'wide', iconName: 'help' }), error);
  }

  const box = el('textarea', { value: help.text, maxLength: 2000, lang: help.language });
  const blanks = el('div', { className: 'stack' });
  const showBlanks = () => {
    const found = blanksIn(box.value);
    blanks.hidden = !found.length;
    blanks.replaceChildren(el('p', { textContent: 'Fill in the blanks. Tap one to jump to it.' }), el('div', { className: 'row' },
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

  const asked = el('div', { className: 'stack', hidden: true }, el('p', {}, el('strong', { textContent: HELP_ASK[help.kind] })),
    el('div', { className: 'row' }, button('Yes', () => {
      step.done = true;
      task.done = task.steps.every((s) => s.done);
      update(task);
      if (showing('task', task)) $('taskBody').querySelector('h1').focus();
    }, { className: 'main' }), button('Not yet', () => { asked.hidden = true; })));
  const ask = () => { asked.hidden = false; };

  const actions = el('div', { className: 'row' }, button('Copy', async () => {
    try {
      await navigator.clipboard.writeText(box.value);
      status.textContent = 'Copied.';
    } catch {
      box.select();
      status.textContent = 'Your browser blocked copying. The text is selected, so you can copy it yourself.';
    }
    ask();
  }));
  if (navigator.share) {
    actions.append(button('Share', async () => {
      try {
        await navigator.share({ text: box.value });
        ask();
      } catch (err) {
        if (err.name !== 'AbortError') status.textContent = 'Sharing did not work. Try Copy.';
      }
    }));
  }
  const read = button('Read it aloud', async () => {
    if (recorder || requestingMic || !box.value.trim()) return;
    read.disabled = true;
    replyAudio.pause();
    status.textContent = 'Preparing the audio…';
    try {
      const { voice } = await api('/api/reply-voice', { action: 'preview', message: box.value, language: help.language });
      if (!box.isConnected) return;
      replyAudio.src = 'data:audio/mpeg;base64,' + voice;
      await replyAudio.play();
      status.textContent = '';
    } catch (err) {
      status.textContent = 'Could not read it aloud. ' + err.message;
    } finally {
      read.disabled = false;
    }
  }, { iconName: 'sound' });
  actions.append(read);
  if (help.kind === 'message' && !task.replySentId) {
    actions.append(button('Send by email', () => {
      if (blanksIn(box.value).length) {
        status.textContent = 'Fill in the blanks before you email it.';
        return;
      }
      if (task.draftReply?.trim() && task.draftReply !== box.value && !confirm('Replace the email reply already saved with this task?')) return;
      task.draftReply = box.value;
      task.replySubject = help.title;
      task.replyLanguage = help.language;
      task.steps.forEach((s) => { if (s.kind === 'email_reply') delete s.kind; });
      step.kind = 'email_reply'; // sending the email is what finishes this step
      update();
      const reply = $('taskBody').querySelector('.reply');
      reply.open = true;
      reply.querySelector('[name=to]').focus();
    }));
  }

  const picker = el('select', {}, ...Object.entries(LANGUAGES).map(([value, name]) => el('option', { value, textContent: name })));
  picker.value = help.language;
  const again = button('Write it again', () => {
    if (help.edited && !confirm('Write it again? Your changes will be lost.')) return;
    replyAudio.pause();
    writeHelp(task, picker.value);
  });
  return el('section', { id: 'help', className: 'help' }, el('h2', { textContent: help.title, tabIndex: -1 }),
    el('label', {}, 'Check it and change anything you like', box), blanks, actions, status, asked,
    el('label', {}, 'Language', picker), again, error);
}

/* ---------- stay with me ---------- */

// The timer belongs to one step. It is dropped if that step is ticked, the task goes, or it ran out hours ago.
function timerTask() {
  const { timer } = state;
  if (!timer) return null;
  const task = state.tasks.find((t) => t.id === timer.taskId);
  const step = task?.steps.find((s) => !s.done);
  const forgotten = timer.paused === null && Date.now() - timer.endsAt > 6 * 3600000;
  if (step?.text === timer.step && !forgotten) return task;
  state.timer = null;
  save();
  return null;
}

function stayRow(task) {
  return el('div', { className: 'stack' }, el('h2', { textContent: 'Stay with me while I do it' }),
    el('div', { className: 'row' }, ...[5, 10, 25].map((minutes) => button(`${minutes} minutes`, () => {
      const other = timerTask();
      if (other && other !== task && !confirm(`Stop the timer for "${other.title}" and start this one?`)) return;
      state.timer = { ...startTimer(minutes, Date.now()), taskId: task.id, step: task.steps.find((s) => !s.done).text };
      save();
      readyChime();
      location.hash = `#focus/${task.id}`;
    }))));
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
  location.replace(`#checkin/${task.id}`);
}

// Runs every half second and on every screen change. All it reads is the saved end time.
function drawTimer() {
  const task = timerTask();
  const onFocus = showing('focus');
  $('timerBar').hidden = !task || onFocus;
  if (!task) {
    $('timerNews').textContent = '';
    if (onFocus) location.replace(`#task/${route.task.id}`);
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
    $('ring').style.setProperty('--left', `${(left / timer.total) * 100}%`);
    const words = timer.paused === null ? '' : 'Paused';
    if ($('focusState').textContent !== words) $('focusState').textContent = words;
    $('focusPause').textContent = timer.paused === null ? 'Pause' : 'Carry on';
    return;
  }
  $('timerBar').href = `#focus/${task.id}`;
  $('timerBar').className = up ? 'up' : '';
  $('timerBar').textContent = up ? 'Time’s up. Tell me how it went' : `${clock(left)} ${timer.paused === null ? 'left' : 'paused'} · ${timer.step}`;
  const news = up ? 'Time’s up. Tell me how it went.' : '';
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

function taskRows(tasks) {
  return el('ul', { className: 'list' }, ...tasks.map((task) => {
    const done = task.steps.filter((s) => s.done).length;
    return el('li', {}, el('a', { href: `#task/${task.id}` },
      el('span', {}, el('strong', { textContent: task.title }),
        el('small', { textContent: `${done} of ${task.steps.length} steps done` })),
      el('span', { className: 'when', textContent: task.done ? 'Finished' : dueText(task) }), icon('next')));
  }));
}

function renderTasks() {
  const open = openTasks();
  const finished = state.tasks.filter((t) => t.done);
  const next = nextTask();
  $('band').replaceChildren(...(next ? [
    el('h2', { textContent: next.title }),
    el('p', {}, el('strong', { textContent: dueText(next) })),
    el('p', { textContent: 'Got two minutes? Let’s do one small step.' }),
    button('Start check-in', () => startCheckin(next), { className: 'main wide', iconName: 'mic' }),
  ] : [
    el('h2', { textContent: open.length ? 'Nothing to chase today' : 'Nothing waiting' }),
    el('p', { textContent: open.length ? 'You asked to be reminded later. Open a task below if you want to start now.' : 'Say what you’ve been putting off. Chaser will break it into small steps.' }),
  ]));
  $('open').replaceChildren(open.length ? taskRows(open) : el('p', { className: 'soft empty', textContent: 'Nothing pending.' }));
  $('finished').replaceChildren(...(finished.length ? [taskRows(finished)] : []));
  $('finishedBox').hidden = !finished.length;
}

function renderTask(task) {
  const replyOpen = $('taskBody').querySelector('.reply')?.open;
  const current = task.steps.find((s) => !s.done);
  const steps = el('ul', { className: 'steps' }, ...task.steps.map((step, i) => {
    const box = el('input', { type: 'checkbox', checked: step.done, disabled: step.kind === 'email_reply' && !!task.replySentId });
    box.addEventListener('change', () => {
      step.done = box.checked;
      task.done = task.steps.every((s) => s.done);
      update(task);
      $('taskBody').querySelectorAll('.steps input')[i]?.focus();
    });
    const item = el('li', { className: step === current ? 'now' : '' },
      el('label', {}, box, el('span', { className: step.done ? 'done' : '', textContent: step.text })));
    if (step === current) item.setAttribute('aria-current', 'step');
    return item;
  }));
  const title = el('h1', { textContent: task.title, tabIndex: -1 });
  const due = el('div', { className: 'due' }, el('span', { textContent: task.done ? 'Finished' : dueText(task) }));
  if (!task.done && task.deadline) due.append(button('Calendar', () => downloadReminder(task), { iconName: 'calendar' }));
  const body = [title, el('p', { textContent: task.summary }), due];
  if (!task.done && task.remindOn > today()) {
    body.push(el('p', { className: 'soft', textContent: `I'll bring this up again on ${niceDate(task.remindOn)}.` }));
  }
  body.push(steps);
  if (task.done) {
    body.push(button('Not finished yet', () => {
      task.done = false;
      const step = task.steps.findLast((s) => s.kind !== 'email_reply' || !task.replySentId);
      if (step) step.done = false; else task.done = true;
      update();
    }));
  } else {
    body.push(button('Talk me through it', () => startCheckin(task), { className: 'main', iconName: 'mic' }));
    if (current && timerTask() !== task) body.push(stayRow(task));
    if (current) body.push(helpBox(task));
  }
  if (task.draftReply || task.replySubject !== undefined) {
    const reply = replyEditor(task);
    if (replyOpen) reply.open = true;
    body.push(reply);
  }
  body.push(button('Delete', () => {
    if (!confirm(`Delete "${task.title}"? This can't be undone.`)) return;
    state.tasks = state.tasks.filter((t) => t !== task);
    save();
    drawTimer();
    location.replace('#tasks');
  }, { className: 'danger', iconName: 'trash' }));
  $('taskBody').replaceChildren(...body);
}

let doneSay = '';
function renderDone(task) {
  $('doneTitle').textContent = `${task.title}: done!`;
  $('doneSay').textContent = doneSay || 'Well done. That’s one less thing to worry about.';
  doneSay = '';
  $('doneSteps').replaceChildren(...task.steps.map((s) => el('li', {}, icon('check'), el('span', { textContent: s.text }))));
  const next = nextTask();
  $('doneNext').hidden = !next;
  $('doneNext').textContent = next ? `Next: ${next.title}` : '';
  $('doneNext').onclick = () => startCheckin(next);
}

const showing = (view, task) => route.view === view && (!task || route.task === task);

// Saves and redraws. A task that has just been finished on its own page moves on to the done page.
function update(changed) {
  save();
  if (changed?.done && showing('task', changed)) return location.replace(`#done/${changed.id}`);
  if (showing('tasks')) renderTasks();
  if (showing('task')) renderTask(route.task);
  drawTimer();
}

function downloadReminder(task) {
  const esc = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//chaser//EN', 'BEGIN:VEVENT',
    `UID:${task.id}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART;VALUE=DATE:${task.deadline.replaceAll('-', '')}`, `SUMMARY:${esc(task.title)}`,
    `DESCRIPTION:${esc(task.summary)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const link = el('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'reminder.ics' });
  link.click();
  URL.revokeObjectURL(link.href);
}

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
  $('fileName').textContent = file ? file.name : 'A bill, notice or letter';
  $('photoLabel').textContent = photo ? 'Retake' : 'Add a photo';
}

const MB = 1024 * 1024;
const LONGEST = 2400; // pixels; still sharp enough to read small print

// Phone photos are often too big to upload. Small ones go through untouched.
async function shrinkPhoto(file) {
  // 'from-image' applies the phone's rotation, which would otherwise be lost
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!image) {
    if (file.size <= 3 * MB) return file;
    throw new Error('Could not open that photo. Try another one.');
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
  if (!blob) throw new Error('Could not open that photo. Try another one.');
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
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) throw new Error('Choose a JPEG or PNG photo, or a PDF.');
      const photo = file.type !== 'application/pdf';
      if (photo) {
        $('addButton').disabled = true;
        $('addStatus').textContent = 'Getting your photo ready…';
        file = await shrinkPhoto(file);
        if (pick !== picks) return;
      }
      if (file.size > 3 * MB) {
        throw new Error(photo ? 'That photo is still over 3 MB after shrinking. Take a closer photo of just the paper.' : 'That PDF is over 3 MB. Choose a smaller one, or take a photo of the page.');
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
  if (!chosen) return void ($('addError').textContent = 'Add a photo or PDF first.');
  const file = chosen;
  const docLanguage = $('docLanguage').value;
  const controls = $('addForm').querySelectorAll('button, input, select');
  reading = true;
  controls.forEach((c) => (c.disabled = true));
  $('progress').hidden = false;
  $('addStatus').textContent = 'Reading your document. This can take a minute.';
  try {
    const t = await api('/api/explain', { data: await toBase64(file), type: file.type, docLanguage, language: state.language });
    const steps = t.steps.length ? t.steps : [t.title];
    const taskSteps = steps.map((text) => ({ text, done: false }));
    if (t.draft_reply) taskSteps.push({ text: 'Send email reply', kind: 'email_reply', done: false });
    const task = { id: crypto.randomUUID(), title: t.title, summary: t.summary, deadline: t.deadline,
      draftReply: t.draft_reply, ...(t.draft_reply && { replyTo: t.reply_to, replySubject: t.reply_subject || t.title, replyLanguage: docLanguage }),
      steps: taskSteps, remindOn: '', done: false };
    state.tasks.push(task);
    choose(null);
    update();
    if (showing('add')) location.replace(`#task/${task.id}`);
  } catch (err) {
    $('addError').textContent = err.message;
  } finally {
    reading = false;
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
let recorder = null;
let requestingMic = false;

function startCheckin(task) {
  autoStart = true;
  if (location.hash === `#checkin/${task.id}`) navigate(); else location.hash = `#checkin/${task.id}`;
}

function openCheckin(task) {
  talking = false;
  lastSaid = '';
  $('checkBack').href = `#task/${task.id}`;
  $('checkTitle').textContent = `${task.title} · ${dueText(task)}`;
  $('say').textContent = 'Got two minutes? Let’s do one small step.';
  $('heard').textContent = $('checkError').textContent = $('checkStatus').textContent = '';
  $('answer').value = '';
  $('micLabel').textContent = `Tap and answer in ${LANGUAGES[state.language]}`;
  $('answers').hidden = $('again').hidden = $('checkHome').hidden = $('checkHelp').hidden = true;
  $('start').hidden = false;
  $('start').textContent = 'Start check-in';
  setBusy(false);
  if (autoStart) turn(worked ? { worked } : {});
  autoStart = worked = false;
}

const setBusy = (busy, except) => $('checkin').querySelectorAll('button, input').forEach((b) => {
  if (b !== except) b.disabled = busy;
});

async function turn(input) {
  const { task } = route;
  const from = visit;
  talking = true;
  $('checkError').textContent = '';
  $('checkStatus').textContent = 'Thinking…';
  $('voice').pause();
  setBusy(true);
  try {
    const r = await api('/api/checkin', { task, language: state.language, lastSaid, ...input });
    if (from !== visit) return;
    lastSaid = r.say;
    $('say').textContent = r.say;
    $('say').lang = state.language;
    $('heard').textContent = r.heard && (input.audio || input.typed) ? `You said: “${r.heard}”` : '';
    $('again').hidden = !r.voice;
    $('again').lastChild.textContent = 'Hear it again';
    if (r.voice) {
      $('voice').src = `data:audio/mpeg;base64,${r.voice}`;
      $('voice').play().catch((err) => { // the words are on screen if the browser blocks sound
        if (err.name === 'NotAllowedError') $('again').lastChild.textContent = 'Tap to hear it';
      });
    }
    applyAnswer(task, r);
  } catch (err) {
    if (from !== visit) return;
    $('checkError').textContent = err.message;
    if (!lastSaid) talking = false;
  } finally {
    if (from === visit) {
      $('checkStatus').textContent = '';
      setBusy(false);
    }
  }
}

function applyAnswer(task, { intent, remind_on, say }) {
  if (intent === 'step_done') {
    const step = task.steps.find((s) => !s.done);
    if (step) step.done = true;
    task.done = task.steps.every((s) => s.done);
  } else if (intent === 'task_done') {
    task.steps.forEach((s) => (s.done = true));
    task.done = true;
  }
  task.remindOn = intent === 'later' ? remind_on : '';
  save();
  drawTimer();
  if (task.done) {
    doneSay = say;
    return location.replace(`#done/${task.id}`);
  }
  const later = intent === 'later';
  const next = later && nextTask();
  $('answers').hidden = later;
  $('checkHome').hidden = !later;
  $('checkHelp').hidden = intent !== 'stuck';
  $('start').hidden = !next;
  if (next) $('start').textContent = `Next: ${next.title}`;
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

document.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => turn({ answer: b.dataset.answer })));

$('typed').addEventListener('submit', (e) => {
  e.preventDefault();
  const answer = $('answer').value.trim();
  if (!answer) return;
  $('answer').value = '';
  turn({ answer, typed: true });
});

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
    text.textContent = 'Stop recording';
    button.classList.add('recording');
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    onError(new Error('I can’t record audio. Check microphone access or use the buttons.'));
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

/* ---------- say your tasks ---------- */

function openSpeak() {
  $('speakTitle').textContent = `Tell me what you’ve been putting off, in ${LANGUAGES[state.language]}`;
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
  const item = el('li', {}, el('label', { className: 'pick' }, add, 'Add this task'), el('label', {}, 'Task', title),
    el('label', {}, 'Due date, if there is one', date), el('ul', {}, ...task.steps.map((textContent) => el('li', { textContent }))));
  item.read = () => add.checked && { ...task, title: title.value.trim(), deadline: date.value };
  return item;
}

async function capture(input) {
  const from = visit;
  $('speakError').textContent = $('speakHeard').textContent = '';
  $('speakStatus').textContent = 'Finding your tasks…';
  $('speakProgress').hidden = false;
  speakBusy(true);
  const showHeard = (heard) => { $('speakHeard').textContent = heard ? `You said: “${heard}”` : ''; };
  try {
    const { heard, tasks } = await api('/api/capture', { language: state.language, ...input });
    if (from !== visit) return;
    showHeard(heard);
    $('speakList').replaceChildren(...tasks.map(foundTask));
    $('speakTitle').textContent = tasks.length === 1 ? 'I found one task' : `I found ${tasks.length} tasks`;
    $('speakAsk').hidden = true;
    $('speakResults').hidden = false;
    $('speakTitle').focus();
  } catch (err) {
    if (from !== visit) return;
    showHeard(err.heard);
    $('speakError').textContent = err.message;
  } finally {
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
  $('speakStatus').textContent = 'Listening. Tap again when you’ve finished.';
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
  if (said) capture({ said }); else $('speakError').textContent = 'Say or type what you need to do.';
});

$('speakAgain').addEventListener('click', () => {
  openSpeak();
  $('speakTitle').focus();
});

$('speakResults').addEventListener('submit', (e) => {
  e.preventDefault();
  const picked = [...$('speakList').children].map((item) => item.read()).filter(Boolean);
  $('speakError').textContent = !picked.length ? 'Tick at least one task to add.'
    : picked.some((task) => !task.title) ? 'Give each ticked task a name.' : '';
  if ($('speakError').textContent) return;
  state.tasks.push(...picked.map(({ title, summary, deadline, steps }) => ({ id: crypto.randomUUID(), title, summary, deadline,
    draftReply: '', steps: steps.map((text) => ({ text, done: false })), remindOn: '', done: false })));
  save();
  location.replace('#tasks');
});

/* ---------- start ---------- */

const TITLES = { about: 'The thing you keep putting off, chased until it’s done', tasks: 'My tasks', add: 'Add paperwork', speak: 'Say your tasks' };
let route = {};

function navigate() {
  const [name, id] = location.hash.slice(1).split('/');
  let view = name || (localStorage.getItem('chaser') ? 'tasks' : 'about');
  const needsTask = ['task', 'checkin', 'done', 'focus'].includes(view);
  const task = needsTask ? state.tasks.find((t) => t.id === id) : undefined;
  if (needsTask ? !task : !TITLES[view]) return location.replace('#tasks');
  if (view === 'checkin' && task.done) return location.replace(`#task/${id}`);

  if (view === 'focus' && timerTask() !== task) return location.replace(`#task/${id}`);

  const first = !route.view;
  visit++;
  if (recorder) recorder.instance.stop();
  replyAudio.pause();
  if (view !== 'done') $('voice').pause(); // the congratulation may finish on the done page
  $('taskBody').replaceChildren(); // drops an unsent reply form, so nothing can be approved off screen
  route = { view, task };

  if (view === 'tasks') renderTasks();
  if (view === 'task') renderTask(task);
  if (view === 'done') renderDone(task);
  if (view === 'speak') openSpeak();
  if (view === 'focus') {
    $('focusStep').textContent = state.timer.step;
    $('focusBack').href = `#task/${id}`;
  }
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id !== view));
  document.body.dataset.view = view;
  document.title = `${TITLES[view] || task.title} · Chaser`;
  if (!first) {
    scrollTo(0, 0);
    $(view).querySelector('h1').focus({ preventScroll: true });
  }
  if (view === 'checkin') openCheckin(task);
  drawTimer();
  keepAwake();
  const startHelp = autoHelp;
  autoHelp = false;
  if (startHelp && view === 'task' && $('help')) {
    if (!$('help').querySelector('textarea')) writeHelp(task, state.language);
    $('help').scrollIntoView();
  }
}

for (const id of ['language', 'docLanguage', 'explainLanguage']) {
  $(id).append(...Object.entries(LANGUAGES).map(([value, name]) => el('option', { value, textContent: name })));
}
$('languageList').append(...Object.entries(LANGUAGES).map(([lang, textContent]) => el('li', { lang, textContent })));
const pickers = [$('language'), $('explainLanguage')];
pickers.forEach((picker) => {
  picker.value = state.language;
  picker.addEventListener('change', () => {
    state.language = picker.value;
    pickers.forEach((p) => (p.value = state.language));
    save();
  });
});
addEventListener('hashchange', navigate);
document.addEventListener('visibilitychange', () => { drawTimer(); keepAwake(); });
setInterval(drawTimer, 500);
navigate();
