// Runs the whole flow against a fake Sarvam API, so it needs no key and spends no credits.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import explain from './api/explain.js';
import checkin, { isEcho } from './api/checkin.js';
import capture, { cleanTasks } from './api/capture.js';
import { dayFromCode } from './lib/dates.js';
import help, { blankUnknown } from './api/help.js';
import { lastSevenDays, loadState, pickTask, tick } from './public/tasks.mjs';
import { fitLines, nearStones } from './public/scene.mjs';
import { clock, pauseTimer, resumeTimer, startTimer, timeLeft } from './public/timer.mjs';
import replyVoice from './api/reply-voice.js';
import draft, { translateDraft } from './api/draft.js';
import { indiaDate } from './lib/sarvam.js';

process.env.SARVAM_API_KEY = 'fake';
let calls, fake;

beforeEach(() => {
  calls = [];
  fake = { job: 'completed', transcript: 'kal karunga', model: {}, documentTail: '', voiceFails: false, down: 0, prism: null, everything: 0, translate: (text) => `«${text}»`, dictate: 'Tidy words.' };
});

globalThis.fetch = async (url, options = {}) => {
  const path = new URL(url).pathname;
  calls.push({ path, body: options.body });
  const ok = (body) => ({ ok: true, json: async () => body });
  if (path.endsWith('/job/parse')) return ok({ job_id: 'j1' });
  if (path.endsWith('/status')) return ok({ status: fake.job });
  if (path.endsWith('/results')) {
    return ok({ documents: [{ pages: [{ blocks: [
      { text: 'second' + fake.documentTail, reading_order: 2 }, { text: 'first', reading_order: 1 },
    ] }] }] });
  }
  if (path === '/speech-to-text') return ok({ transcript: fake.transcript });
  if (path === '/text-to-speech') {
    return fake.voiceFails ? { ok: false, status: 500, statusText: 'down', json: async () => ({}) } : ok({ audios: ['bXAz'] });
  }
  const fails = (status) => ({ ok: false, status, statusText: 'down', json: async () => ({}) });
  if (path === '/v2/systemone' && JSON.parse(options.body).questions.pick.criteria.everything) return ok({ answers: { pick: { choice: 'everything', probabilities: { everything: fake.everything } } } });
  if (path === '/v2/systemone') return fake.prism ? ok({ answers: { pick: { choice: fake.prism[0], confidence: 0.99, probabilities: { step_done: 0, task_done: 0, [fake.prism[0]]: fake.prism[1], ...fake.prism[2] } } } }) : fails(503);
  if (path === '/translate') return ok({ translated_text: fake.translate(JSON.parse(options.body).input) });
  if (path === '/v2/dictate') return ok({ text: fake.dictate, transcript: 'um', degraded: null });
  if (fake.down && JSON.parse(options.body).model === 'sarvam-105b') return fails(fake.down);
  // An array gives one answer per call; null stands for missing content.
  const model = Array.isArray(fake.model) ? fake.model.shift() : fake.model;
  return ok({ choices: [{ message: { content: model && JSON.stringify(model) } }] });
};

async function post(handler, body) {
  const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; } };
  await handler({ method: 'POST', body }, res, { pollMs: 0 });
  return res;
}
test('reply voice previews the draft through Bulbul', async () => {
  const res = await post(replyVoice, { action: 'preview', message: 'நன்றி', language: 'ta-IN' });
  assert.equal(res.body.voice, 'bXAz');
  assert.deepEqual(paths(), ['/text-to-speech']);
  assert.equal(JSON.parse(calls[0].body).text, 'நன்றி');
});

test('reply voice only approves the explicit English phrase', async () => {
  const recording = { action: 'approve', audio: 'aGk=', audioType: 'audio/webm;codecs=opus' };
  for (const transcript of ['', 'do not send it', 'send it tomorrow', 'Send it.']) {
    fake.transcript = transcript;
    const res = await post(replyVoice, recording);
    assert.equal(res.body.approved, transcript === 'Send it.');
    assert.equal(res.body.heard, transcript);
  }
  assert.equal(calls[0].body.get('language_code'), 'en-IN');
  assert.ok(paths().every((path) => path === '/speech-to-text'));
});

const paths = () => calls.map((c) => c.path);
const upload = { data: 'aGk=', type: 'image/png', docLanguage: 'en-IN', language: 'hi-IN' };
const task = { title: 'Power bill', summary: '', deadline: '', steps: [{ text: 'Find the number', done: false }] };

test('explain: reads blocks in order and returns a task', async () => {
  fake.model = { title: 'Bill', summary: 's', steps: ['a', 'b'], deadline: '2027-01-05', draft_reply: '', reply_subject: '' };
  const res = await post(explain, upload);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { ...fake.model, reply_to: '', number_lines: '' });
  assert.match(JSON.parse(calls.at(-1).body).messages[1].content, /first\nsecond/);
});

test('explain: suggests a printed reply address only when it is unambiguous', async () => {
  fake.model = { title: 'RSVP', steps: ['a'], deadline: '', draft_reply: 'I can attend.', reply_subject: 'RSVP' };
  fake.documentTail = ' Email events@example.org. Contact events@example.org to RSVP.';
  assert.equal((await post(explain, upload)).body.reply_to, 'events@example.org');
  fake.documentTail += ' Office: admin@example.org.';
  assert.equal((await post(explain, upload)).body.reply_to, '');
});

test('explain: drops a deadline that is not a date', async () => {
  fake.model = { title: 'Bill', summary: 's', steps: ['a'], deadline: 'soon', draft_reply: '' };
  assert.equal((await post(explain, upload)).body.deadline, '');
});

test('explain: a missing or blank answer is retried once as plain text', async () => {
  const blank = { title: '', summary: '', steps: [], deadline: '', draft_reply: '' };
  const good = { title: 'Bill', summary: 's', steps: ['a', ' ', 'b'], deadline: '', draft_reply: '' };
  for (const first of [null, blank]) {
    calls = [];
    fake.model = [first, good];
    const res = await post(explain, upload);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body.steps, ['a', 'b']);
    const asked = calls.filter((c) => c.path === '/v2/chat/completions');
    assert.deepEqual(asked.map((c) => JSON.parse(c.body).response_format.type), ['json_object', 'text']);
  }
});

test('explain: three blank answers, backup included, are an error, not an empty task', async () => {
  const blank = { title: '', summary: '', steps: [''], deadline: '', draft_reply: '' };
  fake.model = [blank, blank, blank];
  const res = await post(explain, upload);
  assert.equal(res.code, 502);
  assert.match(res.body.error, /incomplete/);
  assert.equal(paths().filter((path) => path === '/v2/chat/completions').length, 3);
});

test('explain: a failed read stops before the model', async () => {
  fake.job = 'failed';
  assert.equal((await post(explain, upload)).code, 502);
  assert.ok(!paths().includes('/v2/chat/completions'));
});

test('explain: rejects other file types', async () => {
  assert.equal((await post(explain, { ...upload, type: 'text/plain' })).code, 400);
});

test('checkin: opens without listening, and speaks', async () => {
  fake.model = { say: 'Namaste' };
  const res = await post(checkin, { task, language: 'hi-IN' });
  assert.deepEqual(paths(), ['/v2/chat/completions', '/text-to-speech']);
  assert.equal(res.body.voice, 'bXAz');
});

test('checkin: a spoken "later" becomes a future date', async () => {
  fake.model = { intent: 'later', remind_on: '2020-01-01', say: 'Theek hai' };
  const res = await post(checkin, { task, language: 'hi-IN', audio: 'aGk=', audioType: 'audio/webm;codecs=opus' });
  assert.deepEqual(paths(), ['/speech-to-text', '/v2/systemone', '/v2/chat/completions', '/text-to-speech']);
  assert.equal(calls[0].body.get('file').type, 'audio/webm');
  assert.equal(res.body.heard, 'kal karunga');
  assert.equal(res.body.remind_on, indiaDate(1));
});

test('checkin: silence is reported, not guessed at', async () => {
  fake.transcript = '';
  const res = await post(checkin, { task, language: 'hi-IN', audio: 'aGk=', audioType: 'audio/webm' });
  assert.equal(res.code, 422);
  assert.deepEqual(paths(), ['/speech-to-text']);
});

test('checkin: the answer still counts when the voice fails', async () => {
  fake.voiceFails = true;
  fake.model = { intent: 'step_done', remind_on: '', say: 'Badhiya' };
  const res = await post(checkin, { task, language: 'hi-IN', answer: 'done' });
  assert.equal(res.code, 200);
  assert.equal(res.body.intent, 'step_done');
  assert.equal(res.body.voice, null);
});

test('checkin: hearing its own words back never ticks a step', async () => {
  const lastSaid = '31 दिसंबर 2026 तक 1,375 रुपये का बिजली बिल देय है। उपभोक्ता संख्या 0000 1234 000 को अभी नोट कर लें।';
  fake.transcript = '31 दिसंबर 2026 तक 1375 रुपये का बिजली बिल देय है। उपभोक्ता संख्या 00001234000 को अभी नोट कर लें।';
  fake.model = { intent: 'step_done', remind_on: '', say: 'क्या यह कदम पूरा हो गया?' };
  const res = await post(checkin, { task, language: 'hi-IN', lastSaid, audio: 'aGk=', audioType: 'audio/webm' });
  assert.equal(res.code, 200);
  assert.equal(res.body.intent, 'other');
  assert.equal(res.body.say, fake.model.say);
});

test('checkin: real answers are not mistaken for an echo', () => {
  const said = 'Your power bill is due on Friday. Have you found the consumer number on the bill?';
  assert.ok(isEcho('have you found the consumer number on the bill', said));
  for (const answer of ['हो गया', 'Done', 'yes', 'I found it, thanks', 'Remind me on Friday please', 'Where is the number on this page?', '']) {
    assert.ok(!isEcho(answer, said), answer);
  }
});

test('daily limits stop calls before they reach Sarvam', async (t) => {
  t.after(() => { delete process.env.DAILY_DOCUMENTS; delete process.env.DAILY_TALKS; });
  process.env.DAILY_DOCUMENTS = process.env.DAILY_TALKS = '0';
  const over = [
    await post(explain, upload),
    await post(checkin, { task, language: 'hi-IN' }),
    await post(replyVoice, { action: 'preview', message: 'Hello', language: 'en-IN' }),
    await post(replyVoice, { action: 'approve', audio: 'aGk=', audioType: 'audio/webm' }),
  ];
  for (const res of over) {
    assert.equal(res.code, 429);
    assert.match(res.body.error, /limit for today/);
  }
  assert.deepEqual(calls, []);
});

test('explain: a PDF over five pages is refused', async () => {
  const pdf = (pages) => Buffer.from('%PDF-1.4 /Type /Pages ' + '<< /Type /Page >> '.repeat(pages)).toString('base64');
  const res = await post(explain, { ...upload, type: 'application/pdf', data: pdf(6) });
  assert.equal(res.code, 400);
  assert.match(res.body.error, /up to 5 pages/);
  assert.deepEqual(calls, []);
  fake.model = { title: 'Bill', steps: ['a'] };
  assert.equal((await post(explain, { ...upload, type: 'application/pdf', data: pdf(5) })).code, 200);
});

test('checkin: a very long answer is refused', async () => {
  const res = await post(checkin, { task, language: 'hi-IN', answer: 'a'.repeat(9000) });
  assert.equal(res.code, 400);
  assert.deepEqual(calls, []);
});

test('checkin: the current and next steps are worked out in code', async () => {
  const sent = () => {
    const { messages } = JSON.parse(calls.find((c) => c.path === '/v2/chat/completions').body);
    return JSON.parse(messages[1].content.split('\n')[0].replace('Facts: ', ''));
  };
  const cases = [
    [[false, false, false], 'one', 'two'],
    [[true, false, false], 'two', 'three'],
    [[false, true, false], 'one', 'three'],
    [[true, true, false], 'three', 'none'],
  ];
  const lastSaid = 'Please open the bill and check the date now';
  for (const [done, current, next] of cases) {
    const steps = ['one', 'two', 'three'].map((text, i) => ({ text, done: done[i] }));
    for (const input of [{}, { answer: 'done', lastSaid }, { answer: lastSaid, lastSaid }]) { // opening, answer, echo
      calls = [];
      fake.model = { intent: 'other', remind_on: '', say: 'ok' };
      assert.equal((await post(checkin, { task: { ...task, steps }, language: 'en-IN', ...input })).code, 200);
      assert.equal(sent().current_step, current);
      assert.equal(sent().next_step, next);
    }
  }
});

const found = { title: 'Pay fees', summary: 's', steps: ['Open the app', 'Pay'], deadline: '' };

test('capture: speech becomes a clean list of tasks', async () => {
  fake.transcript = 'Fees by Friday, and dentist';
  const friday = indiaDate(5);
  fake.model = { no_task_reason: '', tasks: [{ ...found, deadline_day: 'in_5_days', deadline_words: 'by friday', extra: 'x' }, { ...found, title: ' ' }, { title: 'No steps' }, null] };
  const res = await post(capture, { language: 'hi-IN', audio: 'aGk=', audioType: 'audio/webm;codecs=opus' });
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { heard: 'Fees by Friday, and dentist', tasks: [{ ...found, deadline: friday }] });
  assert.deepEqual(paths(), ['/speech-to-text', '/v2/chat/completions']);
  const { messages } = JSON.parse(calls.at(-1).body);
  assert.ok(messages[0].content.includes('in Hindi') && messages[0].content.includes('कल means tomorrow'));
  assert.match(messages[1].content, /^<speech>\nFees by Friday, and dentist\n<\/speech>$/);
});

test('capture: typed text skips listening', async () => {
  fake.model = { no_task_reason: '', tasks: [found] };
  assert.equal((await post(capture, { language: 'en-IN', said: 'pay fees' })).body.heard, 'pay fees');
  assert.deepEqual(paths(), ['/v2/chat/completions']);
});

test('capture: at most five tasks, and four steps', () => {
  const many = cleanTasks(Array(7).fill({ ...found, steps: ['a', '', 3, 'b', 'c', 'd', 'e'] }), 'x');
  assert.equal(many.length, 5);
  assert.deepEqual(many[0].steps, ['a', 'b', 'c', 'd']);
});

test('capture: a date needs words that were really said, for one task only', () => {
  const heard = 'मुझे शुक्रवार तक स्कूल फीस भरनी है, और दाँत के डॉक्टर से समय लेना है।';
  const deadline = indiaDate(3);
  const dates = (...words) => cleanTasks(words.map((deadline_words) => ({ ...found, deadline_day: 'in_3_days', deadline: '2020-01-01', deadline_words })), heard).map((t) => t.deadline);
  assert.deepEqual(dates('शुक्रवार तक', 'शुक्रवार तक'), [deadline, '']);
  assert.deepEqual(dates('सोमवार', '', undefined, 'शुक्र'), ['', '', '', '']);
});

test('capture: silence, chatter and bad input get clear messages', async () => {
  fake.transcript = ' ';
  const silent = await post(capture, { language: 'hi-IN', audio: 'aGk=', audioType: 'audio/webm' });
  assert.equal(silent.code, 422);
  assert.match(silent.body.error, /could not hear/);
  fake.model = { tasks: [], no_task_reason: 'small talk' };
  const chatter = await post(capture, { language: 'en-IN', said: 'nice weather' });
  assert.equal(chatter.code, 422);
  assert.match(chatter.body.error, /didn’t catch a task/);
  assert.equal(chatter.body.heard, 'nice weather');
  calls = [];
  for (const bad of [{}, { said: 'a'.repeat(1001) }, { said: 5 }, { audio: 'aGk=', audioType: 'text/plain' }, { said: 'x', language: 'fr' }]) {
    assert.equal((await post(capture, { language: 'en-IN', ...bad })).code, 400);
  }
  process.env.DAILY_TALKS = '0';
  const over = await post(capture, { language: 'en-IN', said: 'pay fees' });
  delete process.env.DAILY_TALKS;
  assert.equal(over.code, 429);
  assert.deepEqual(calls, []);
});

test('capture: blank tasks are retried, then reported', async () => {
  const blank = { tasks: [{ title: '', steps: [] }], no_task_reason: '' };
  fake.model = [blank, { tasks: [found], no_task_reason: '' }];
  assert.equal((await post(capture, { language: 'en-IN', said: 'pay fees' })).code, 200);
  fake.model = [blank, blank, blank];
  assert.equal((await post(capture, { language: 'en-IN', said: 'pay fees' })).code, 502);
});

test('dates: codes become the right day', () => {
  const sunday = '2026-12-27';
  const wednesday = '2026-12-30';
  const friday = '2027-01-01';
  for (const [code, today, want] of [
    ['today', sunday, '2026-12-27'], ['tomorrow', sunday, '2026-12-28'], ['day_after_tomorrow', sunday, '2026-12-29'],
    ['tomorrow', '2026-12-31', '2027-01-01'], ['day_after_tomorrow', '2026-12-30', '2027-01-01'],
    ['tomorrow', '2027-02-28', '2027-03-01'], ['tomorrow', '2028-02-28', '2028-02-29'], ['tomorrow', '2027-04-30', '2027-05-01'],
    ['in_10_days', sunday, '2027-01-06'], ['in_1_day', sunday, '2026-12-28'], ['in_0_days', sunday, sunday], ['in_365_days', sunday, '2027-12-27'],
    ['fri', sunday, '2027-01-01'], ['fri', wednesday, '2027-01-01'], ['this_fri', wednesday, '2027-01-01'], ['mon', sunday, '2026-12-28'],
    ['sat', sunday, '2027-01-02'], ['fri', friday, '2027-01-08'], ['sun', sunday, '2027-01-03'], ['thu', friday, '2027-01-07'],
    ['next_fri', wednesday, '2027-01-08'], ['next_mon', wednesday, '2027-01-04'], ['next_fri', sunday, '2027-01-01'],
    ['next_fri', friday, '2027-01-08'], ['next_sun', friday, '2027-01-10'],
    ['5_jan', sunday, '2027-01-05'], ['31_dec', sunday, '2026-12-31'], ['27_dec', sunday, sunday], ['26_dec', sunday, '2027-12-26'],
    ['05_jan_2027', sunday, '2027-01-05'], ['29_feb', sunday, '2028-02-29'], ['29_feb', '2096-03-01', '2104-02-29'], [' Tomorrow ', sunday, '2026-12-28'],
  ]) assert.equal(dayFromCode(code, today), want, `${code} on ${today}`);
  for (const code of ['', 'none', undefined, null, 5, {}, 'soon', 'friday', 'jan', '31_feb', '0_jan', '32_jan', '5_foo', '5_jan_2026',
    '2026-12-28', 'in_-1_days', 'in_x_days', 'in_1000_days', 'next_week']) assert.equal(dayFromCode(code, sunday), '', String(code));
});

const leak = { title: 'Fix the leak', summary: 'Tap leaks', deadline: '', steps: [{ text: 'Look', done: true }, { text: 'Message the landlord', done: false }, { text: 'Fix a day', done: false }] };

test('help: drafts for the current step and blanks invented details', async () => {
  fake.model = { kind: 'message', title: 'Message', body: 'Hi [name], call 9876543210. Rent is ₹12,500.', items: ['ignored'] };
  const res = await post(help, { task: leak, language: 'en-IN' });
  assert.deepEqual(res.body, { kind: 'message', title: 'Message', body: 'Hi [name], call [number]. Rent is ₹[number].', items: [] });
  const { messages } = JSON.parse(calls.at(-1).body);
  assert.match(messages[1].content, /"current_step":"Message the landlord"/);
  assert.match(messages[0].content, /in English/);
});

test('help: call and checklist need items, and at most five are kept', async () => {
  const call = { kind: 'call', title: 'Call', body: 'Hello', items: ['a', ' ', '[date].', 'b', 'c', 'd', 'e', 'f'] };
  fake.model = [{ ...call, items: [] }, call];
  assert.deepEqual((await post(help, { task: leak, language: 'hi-IN' })).body.items, ['a', 'b', 'c', 'd', 'e']);
  const bad = { kind: 'poem', title: 'x', body: 'x', items: [] };
  fake.model = [bad, bad];
  assert.equal((await post(help, { task: leak, language: 'hi-IN' })).code, 502);
});

test('help: numbers, emails and links survive only if the task has them', () => {
  const facts = 'Pay ₹1,375 by 2026-12-31. Mail help@bank.example, see https://bank.example/pay';
  assert.equal(blankUnknown('₹1375 / १,३७५ / ௧௩௭௫ in 2026, 2 days', facts), '₹1375 / १,३७५ / ௧௩௭௫ in 2026, 2 days');
  assert.equal(blankUnknown('₹1,376 or १३७६ or 98400 12345', facts), '₹[number] or [number] or [number] [number]');
  assert.equal(blankUnknown('help@bank.example me@x.com https://bank.example/pay www.fake.com', facts), 'help@bank.example [email] https://bank.example/pay [link]');
});

test('help: bad input never reaches Sarvam', async () => {
  calls = [];
  const done = { ...leak, steps: [{ text: 'a', done: true }] };
  for (const bad of [{ task: null }, { task: { title: 'x' } }, { task: { ...leak, title: 5 } }, { task: done }, { task: { ...leak, steps: [null] } }, { language: 'fr' }, { task: { ...leak, summary: 'a'.repeat(8001) } }]) {
    assert.equal((await post(help, { task: leak, language: 'en-IN', ...bad })).code, 400);
  }
  process.env.DAILY_TALKS = '0';
  const over = await post(help, { task: leak, language: 'en-IN' });
  delete process.env.DAILY_TALKS;
  assert.equal(over.code, 429);
  assert.deepEqual(calls, []);
});

test('timer: counts from the saved end time, through pauses and reloads', () => {
  const at = 1_000_000;
  const min = 60000;
  let timer = startTimer(10, at);
  assert.equal(timeLeft(timer, at), 10 * min);
  timer = JSON.parse(JSON.stringify(timer)); // a refresh
  assert.equal(timeLeft(timer, at + 4 * min), 6 * min);
  timer = pauseTimer(timer, at + 4 * min);
  assert.equal(timeLeft(timer, at + 500 * min), 6 * min);
  assert.equal(timeLeft(pauseTimer(timer, at + 600 * min), at + 700 * min), 6 * min);
  timer = resumeTimer(JSON.parse(JSON.stringify(timer)), at + 500 * min);
  assert.equal(timeLeft(timer, at + 505 * min), min);
  assert.equal(timeLeft(timer, at + 506 * min), 0);
  assert.equal(timeLeft(timer, at + 9999 * min), 0);
  assert.equal(timeLeft(timer, at - 9999 * min), 10 * min); // the device clock was moved back
  assert.deepEqual([600000, 65000, 60001, 59000, 1, 0].map(clock), ['10:00', '1:05', '1:01', '0:59', '0:01', '0:00']);
});

test('checkin: each chaser has a manner and a voice, and an unknown one is the calm friend', async () => {
  const { LANGUAGES } = await import('./lib/sarvam.js');
  const heard = async (chaser, language) => {
    calls = [];
    fake.model = { say: 'Get up!' };
    assert.equal((await post(checkin, { task: leak, language, chaser })).code, 200);
    const { speaker, pace } = JSON.parse(calls.find((c) => c.path === '/text-to-speech').body);
    return { speaker, pace, system: JSON.parse(calls[0].body).messages[0].content };
  };
  const friend = await heard('friend', 'ta-IN');
  assert.match((await heard('amma', 'ta-IN')).system, /strict but loving Indian mother/);
  assert.match((await heard('driver', 'ta-IN')).system, /auto-rickshaw driver/);
  for (const odd of [undefined, 'constructor', 'boss', 7]) assert.deepEqual(await heard(odd, 'ta-IN'), friend);
  for (const language of Object.keys(LANGUAGES)) {
    const speakers = [];
    for (const chaser of ['friend', 'amma', 'driver']) {
      const { speaker, system } = await heard(chaser, language);
      assert.match(system, /drop the character and the task/);
      speakers.push(speaker);
    }
    assert.equal(new Set(speakers.filter(Boolean)).size, 3, language);
  }
});

test('recap: only true numbers are spoken, and task names are never sent', async () => {
  const { default: recap } = await import('./api/recap.js');
  const { weekOf } = await import('./public/tasks.mjs');
  const week = { language: 'en-IN', chaser: 'driver', steps: 11, days: 4, finished: 2, city: 'Chennai' };
  const line = (n) => `What a ride this week! You did ${n} steps on 4 days and finished 2 tasks. Your little auto has reached Chennai. The meter never looked this good.`;
  calls = [];
  fake.model = [{ say: line(12) }, { say: line(11) }]; // the first one has a wrong number
  const { body } = await post(recap, week);
  assert.equal(body.say, line(11));
  assert.ok(body.voice);
  assert.equal(calls.filter((c) => /chat/.test(c.path)).length, 2);
  for (const bad of [{ steps: 0 }, { days: 8 }, { steps: '11' }, { city: 'x'.repeat(41) }, { language: 'xx' }]) assert.equal((await post(recap, { ...week, ...bad })).code, 400);
  const state = { wins: { '2026-12-27': 2, '2026-12-22': 1 }, tasks: [{ id: 'b', title: 'Passport' }], stamps: [{ task: 'a', on: '2026-12-01' }, { task: 'gone', on: '2026-12-22' }, { task: 'b', on: '2026-12-27' }] };
  const { steps, stamps, finished } = weekOf(state, '2026-12-27');
  assert.deepEqual([steps, stamps, finished], [3, [1, 2], ['Passport']]);
});

test('journey: one stamp for each finished task, kept when the task is deleted', async () => {
  const { stampTrips } = await import('./public/tasks.mjs');
  const { roadPath, STOPS } = await import('./public/journey.mjs');
  const done = (id, on) => ({ id, done: true, steps: [{ text: 'a', done: true, ...(on && { doneOn: on }) }] });
  const state = { tasks: [done('b', '2026-12-02'), done('a', '2026-12-01'), { id: 'c', done: false, steps: [{ text: 'a', done: false }] }], stamps: [] };
  const ids = () => { stampTrips(state); return state.stamps.map((s) => s.task).join(); };
  assert.equal(ids(), 'a,b');
  assert.equal(ids(), 'a,b'); // doing it again adds nothing
  state.tasks.shift(); // deleting keeps the stamp
  assert.equal(ids(), 'a,b');
  state.tasks[0].done = false; // opened again: a tick by mistake
  assert.equal(ids(), 'b');
  assert.equal(STOPS, 12);
  for (const across of [3, 4]) assert.equal(roadPath(across).match(/C/g).length, STOPS / across - 1);
});

test('excuse: an everyday excuse gets a line and a tiny version, and distress never does', async () => {
  const { default: excuse } = await import('./api/excuse.js');
  const ask = async (said, more = {}) => { calls = []; return post(excuse, { task: leak, language: 'en-IN', chaser: 'amma', excuse: said, ...more }); };
  const kinds = (chances) => { const [choice] = Object.entries(chances).sort((a, b) => b[1] - a[1])[0]; fake.prism = [choice, chances[choice], chances]; };
  kinds({ excuse: 0.9, cannot: 0.05, distress: 0.05 });
  fake.model = { say: 'The sofa is tired of you.', tiny: 'Take the bill out' };
  let { body } = await ask('I am tired');
  assert.deepEqual([body.kind, body.say, body.tiny, !!body.voice], ['excuse', 'The sofa is tired of you.', 'Take the bill out', true]);
  kinds({ excuse: 0.1, cannot: 0.8, distress: 0.1 });
  fake.model = { say: 'It can wait.', tiny: 'Take the bill out' };
  assert.equal((await ask('My mother is in hospital')).body.tiny, '');
  kinds({ excuse: 0.75, cannot: 0.05, distress: 0.2 }); // not sure: be gentle
  body = (await ask('nothing matters')).body;
  assert.deepEqual(body, { kind: 'distress', heard: 'nothing matters' });
  assert.ok(!calls.some((c) => /chat|text-to-speech/.test(c.path)));
  fake.prism = null; // Prism is down, so 105B decides
  fake.model = { kind: 'distress', say: 'ha ha', tiny: 'x' };
  assert.equal((await ask('nothing matters')).body.say, undefined);
  assert.equal((await ask(' ')).code, 422);
  assert.equal((await ask('a'.repeat(5000))).code, 400);
  assert.equal((await ask('no', { task: { title: 'x', steps: [{ text: 'a', done: true }] } })).code, 400);
});

test('rehearse: plays by role, keeps secrets out, and stops after six turns', async () => {
  const { default: rehearse } = await import('./api/rehearse.js');
  const { asksSecret, givesSecret, namesSecret } = await import('./lib/secrets.js');
  const ask = async (more) => { calls = []; return post(rehearse, { task: { title: 'Call the bank', step: 'Ask about the fee' }, language: 'en-IN', role: 'bank', ...more }); };
  fake.model = { role: 'bank', say: 'Hello, bank help desk. How can I help?' };
  let { body } = await ask({ action: 'start' });
  assert.deepEqual([body.role, !!body.voice], ['bank', true]);
  fake.model = { upset: 'no', say: 'Which month was the fee in?', over: 'no' };
  const said = [{ who: 'you', words: 'Hello?' }];
  body = (await ask({ action: 'reply', said, words: 'I see a fee I do not know' })).body;
  assert.deepEqual([body.heard, body.say, body.over], ['I see a fee I do not know', 'Which month was the fee in?', false]);
  // A secret goes no further than the check, and is not sent back
  for (const words of ['My OTP is 482 913', 'the number is 4111 1111 1111 1111', 'it is four one two nine', 'मेरा पिन 4821 है']) {
    body = (await ask({ action: 'reply', said, words })).body;
    assert.deepEqual(body, { stop: true }, words);
    assert.deepEqual(calls, []);
  }
  assert.equal(givesSecret('4829', 'My PIN is'), true);
  for (const fine of ['The bill is 1,37,500 rupees', 'It was on 27-12-2026', 'I never got the OTP', 'I called 3 times in 2026']) assert.equal(givesSecret(fine), false, fine);
  assert.equal(namesSecret('my pin code'), false);
  for (const line of ['Could you confirm the last four digits of the account?', 'What is your date of birth?', 'Your customer ID, please.', 'खाते के आखिरी चार अंक बताइए।', 'உங்கள் கணக்கு எண்ணின் கடைசி நான்கு இலக்கங்கள்?', 'അക്കൗണ്ടിന്റെ അവസാന നാല് അക്കങ്ങൾ?']) assert.equal(asksSecret(line, 'my account'), true, line);
  for (const line of ['I will check that today.', 'Which day did it happen?', 'நான் பார்க்கிறேன்.', 'अभी देखती हूँ।']) assert.equal(asksSecret(line), false, line);
  assert.equal(asksSecret('Is it a card or something else?'), true);
  assert.equal(asksSecret('I will block the card now.', 'I lost my card'), false);
  // It may never ask for one, or make up a number
  fake.model = [{ upset: 'no', say: 'Your case is 88123.', over: 'no' }, { upset: 'no', say: 'I will check that.', over: 'no' }];
  assert.equal((await ask({ action: 'reply', said, words: 'Can you look?' })).body.say, 'I will check that.');
  // A line that asks for a secret is swapped in code. The first one is what the real model said on 27 December.
  const real = "Thanks. Let me pull that up. Could you confirm the last four digits of the account you're calling about?";
  const asks = { 'en-IN': [real, 'Please read me the OTP.', 'What is the CVV?', 'Aapka khata number bataiye.', 'Kadaisi naalu ilakkam sollunga.'], 'hi-IN': ['अपना आधार नंबर बताइए।', 'खाते के आखिरी चार अंक क्या हैं?'], 'ta-IN': ['உங்கள் கணக்கு எண் என்ன?', 'ஓடிபி சொல்லுங்கள்.'],
    'te-IN': ['మీ ఖాతా నంబర్ చెప్పండి.', 'చివరి నాలుగు అంకెలు చెప్పండి.'], 'kn-IN': ['ನಿಮ್ಮ ಖಾತೆ ಸಂಖ್ಯೆ ಹೇಳಿ.', 'ಕೊನೆಯ ನಾಲ್ಕು ಅಂಕಿಗಳು?'], 'ml-IN': ['നിങ്ങളുടെ അക്കൗണ്ട് നമ്പർ പറയൂ.', 'പാസ്‌വേഡ് എന്താണ്?'], 'mr-IN': ['तुमचा खाते क्रमांक सांगा.', 'शेवटचे चार अंक सांगा.'],
    'bn-IN': ['আপনার অ্যাকাউন্ট নম্বর বলুন।', 'শেষ চারটি সংখ্যা বলুন।'], 'gu-IN': ['તમારો ખાતા નંબર કહો.', 'છેલ્લા ચાર આંકડા કહો.'], 'pa-IN': ['ਆਪਣਾ ਖਾਤਾ ਨੰਬਰ ਦੱਸੋ।', 'ਆਖਰੀ ਚਾਰ ਅੰਕ ਦੱਸੋ।'] };
  for (const [language, lines] of Object.entries(asks)) for (const line of lines) {
    fake.model = { upset: 'no', say: line, over: 'yes' };
    body = (await ask({ action: 'reply', said, language, words: 'There is a charge on my account' })).body;
    assert.ok(body.say && body.say !== line && !asksSecret(body.say) && body.over === false, `${line} -> ${body.say}`);
    assert.ok(!calls.some((call) => call.url?.includes?.('text-to-speech') && call.body.includes(line)));
  }
  for (const line of ['Thank you, I will check.', 'The bank is open.', 'Shall I send an adhesive?', 'I will call you back.']) assert.equal(asksSecret(line), false, line);
  fake.model = {};
  const failed = await ask({ action: 'reply', said, words: 'Can you look?' });
  assert.deepEqual([failed.code, failed.body.heard], [502, 'Can you look?']);
  fake.model = { upset: 'yes', say: '', over: 'no' };
  assert.deepEqual((await ask({ action: 'reply', said, words: 'I cannot go on' })).body, { kind: 'distress' });
  const five = Array.from({ length: 5 }, () => [{ who: 'you', words: 'Yes?' }, { who: 'caller', words: 'Hello' }]).flat();
  fake.model = { upset: 'no', say: 'Goodbye.', over: 'no' };
  assert.equal((await ask({ action: 'reply', said: five, words: 'Bye' })).body.over, true);
  assert.equal((await ask({ action: 'reply', said: [...five, { who: 'caller', words: 'Bye' }], words: 'One more' })).code, 400);
  fake.model = { good_one: 'You said why you called.', good_two: 'You asked a clear question.', try_line: 'Could you tell me what happens next?' };
  body = (await ask({ action: 'review', said: five })).body;
  assert.equal(body.good.length, 2);
  assert.equal((await ask({ action: 'review', said })).code, 400);
});

test('ring: calls only our agent, never shows the key, and keeps to its limits', async () => {
  const { default: ring } = await import('./api/ring.js');
  const { endCall, startCall } = await import('./lib/limits.js');
  const task = { title: 'Pay the bill', step: 'Find the bill' }, visitor = 'visitor-0000-0001';
  const ask = async (more) => { calls = []; return post(ring, { visitor, task, language: 'en-IN', ...more }); };
  delete process.env.SARVAM_AGENTS_API_KEY;
  assert.equal((await ask({ action: 'start' })).code, 503);
  process.env.SARVAM_AGENTS_API_KEY = 'agents-secret';
  process.env.CALLS_OFF = '1';
  assert.equal((await ask({ action: 'start' })).code, 503);
  delete process.env.CALLS_OFF;
  const real = globalThis.fetch;
  let asked = [], address = 'wss://calls.sarvam.ai/abc';
  globalThis.fetch = async (url, options) => (String(url).startsWith('https://apps.sarvam.ai/') ? (asked.push([String(url), options]), Response.json({ url: address, reference_id: 'r' })) : real(url, options));
  try {
    // Ids sent by the page are ignored
    let { code, body } = await ask({ action: 'start', chaser: 'amma', due: 'Due today', today: 'Sunday, 27 December', app_id: 'other', org_id: 'other' });
    assert.equal(code, 200);
    assert.match(asked[0][0], /apps\/Chaser-call-4c7957fa-2037\/url\?interaction_type=call&version=1$/);
    assert.equal(asked[0][1].headers['X-API-Key'], 'agents-secret');
    assert.ok(!JSON.stringify(body).includes('agents-secret'));
    assert.deepEqual(body.hello, { initial_language_name: 'English', agent_variables: { task_name: 'Pay the bill', next_step: 'Find the bill', due_words: 'Due today', chaser_style: 'strict_amma', today_words: 'Sunday, 27 December' } });
    assert.match(new URL(body.url).searchParams.get('user_identifier'), /^[0-9a-f-]{36}$/);
    // One at a time, then three a day. A call that never rang through is not counted
    assert.equal((await ask({ action: 'start' })).code, 409);
    await ask({ action: 'end' });
    address = 'wss://elsewhere.example/abc';
    assert.equal((await ask({ action: 'start' })).code, 502);
    address = 'wss://calls.sarvam.ai/abc';
    for (const want of [200, 200, 429]) { assert.equal((await ask({ action: 'start' })).code, want); await ask({ action: 'end' }); }
    assert.equal((await ask({ action: 'start', visitor: 'x' })).code, 400);
    for (let i = 0; i < 12; i++) assert.equal(startCall(`other-visitor-${i}`), null);
    assert.equal(startCall('one-more-visitor').code, 429); // 15 in all
    endCall('other-visitor-1', true);
    assert.equal(startCall('one-more-visitor'), null);
  } finally { globalThis.fetch = real; delete process.env.SARVAM_AGENTS_API_KEY; }
  // A secret goes nowhere, and a voice in distress ends the chase
  assert.deepEqual((await ask({ action: 'line', who: 'user', words: 'my OTP is 482913' })).body, { secret: true });
  assert.deepEqual(calls, []);
  assert.deepEqual((await ask({ action: 'line', who: 'bot', words: 'Tell me the last four digits of your card' })).body, { secret: true });
  // Afterwards: what was agreed, with times that make sense
  const said = [{ who: 'bot', words: 'Did you find it?' }, { who: 'user', words: 'Yes, call me at 7' }];
  const result = { upset: 'no', step_done: 'yes', again_words: 'call me at 7', again_date: '2026-12-27', again_time: '19:00', agreed: 'You found it, and I will call again.' };
  fake.model = result;
  assert.deepEqual((await ask({ action: 'after', said, now: '2026-12-27 18:10' })).body, { done: 'yes', agreed: result.agreed, againDate: '2026-12-27', againTime: '19:00' });
  assert.equal((await ask({ action: 'after', said, now: '2026-12-27 19:10' })).body.againDate, '2026-12-28'); // that time has gone today
  fake.model = { ...result, again_date: '2026-12-29', again_time: '' };
  assert.deepEqual([(await ask({ action: 'after', said, now: '2026-12-27 19:10' })).body.againDate], ['2026-12-29']);
  fake.model = { ...result, upset: 'yes' };
  assert.deepEqual((await ask({ action: 'after', said, now: '2026-12-27 18:10' })).body, { care: true });
  assert.deepEqual((await ask({ action: 'after', said: said.slice(0, 1) })).body, { done: 'no' });
});

test('checkin: after a timer it asks how the step went and ticks nothing', async () => {
  calls = [];
  fake.model = { say: 'How did it go?' };
  const res = await post(checkin, { task: leak, language: 'en-IN', worked: true });
  assert.equal(res.code, 200);
  assert.equal(res.body.intent, undefined);
  const { messages } = JSON.parse(calls[0].body);
  assert.match(messages[0].content, /just spent some time on current_step/);
  assert.match(messages[1].content, /"current_step":"Message the landlord"/);
});

test('every language has the same words, names and gaps as English', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const read = async (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const { KEEP, kept } = await import('./scripts/translate.mjs');
  const { LANGUAGES } = await import('./public/i18n.mjs');
  const english = JSON.parse(await read('./public/strings/en.json'));
  const files = (await readdir(new URL('./public/strings/', import.meta.url))).sort();
  assert.deepEqual(files, Object.keys(LANGUAGES).map((l) => `${l.slice(0, 2)}.json`).sort());
  assert.ok(KEEP.global);
  for (const file of files) {
    const strings = JSON.parse(await read(`./public/strings/${file}`));
    assert.deepEqual(Object.keys(strings), Object.keys(english), file);
    for (const key of Object.keys(english)) {
      assert.ok(strings[key].trim(), `${file} ${key} is empty`);
      assert.equal(kept(strings[key]), kept(english[key]), `${file} ${key}`);
    }
    if (file !== 'en.json') assert.ok(strings.stepsDone.indexOf('{total}') < strings.stepsDone.indexOf('{done}'), `${file} says "of 5, 2 done"`);
  }
  // Every key the page asks for exists, and none is left over.
  const page = await read('./public/index.html') + await read('./public/app.mjs') + await read('./public/i18n.mjs') + await read('./public/gmail.mjs') + await read('./public/tasks.mjs') + await read('./public/chasers.mjs') + await read('./public/excuse.mjs') + await read('./public/journey.mjs') + await read('./public/recap.mjs') + await read('./public/guide.mjs') + await read('./public/alive.mjs') + await read('./public/opening.mjs') + await read('./public/reach.mjs') + await read('./public/jokes.mjs') + await read('./public/calendar.mjs') + await read('./public/mascot.mjs') + await read('./public/practice.mjs') + await read('./public/ring.mjs') + await read('./public/nudges.mjs') + await read('./public/trip.mjs');
  const asked = [...page.matchAll(/data-t(?:-\w+)?="(\w+)"|\bt\('(\w+)'/g)].map((m) => m[1] || m[2]);
  assert.deepEqual([...new Set(asked)].filter((key) => !english[key]), []);
  assert.deepEqual(Object.keys(english).filter((key) => !new RegExp(`['"]${key}['"]`).test(page) && !key.startsWith('err')), []);
});

test('errors people can meet are ones the page can translate', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = async (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const known = Object.values(JSON.parse(await read('./public/strings/en.json')));
  const code = await read('./public/gmail.mjs') + (await Promise.all(['capture', 'explain', 'draft', 'ring', 'nudge'].map((f) => read(`./api/${f}.js`)))).join('') + await read('./lib/limits.js');
  for (const start of ['Enter one valid', 'Enter a subject', 'Could not confirm', 'Gmail rejected', 'I could not hear', 'I didn’t catch', 'That PDF is too long', 'No text found', 'Could not read the document', 'The translation lost', 'Chaser has reached']) {
    const text = known.find((s) => s.startsWith(start));
    assert.ok(text && code.includes(text), start);
  }
});

test('a first visit uses the browser language when Chaser speaks it', async () => {
  const { firstLanguage } = await import('./public/i18n.mjs');
  assert.equal(firstLanguage(['ta-IN', 'en-US']), 'ta-IN');
  assert.equal(firstLanguage(['hi']), 'hi-IN');
  assert.equal(firstLanguage(['fr-FR', 'ml-IN']), 'ml-IN');
  assert.equal(firstLanguage(['en-GB', 'hi-IN']), 'en-IN');
  assert.equal(firstLanguage(['fr-FR']), 'en-IN');
  assert.equal(firstLanguage(['bnt', 'kok-IN']), 'en-IN'); // three-letter codes are other languages
});

const job = (id, deadline, added, step, more) => ({ id, deadline, added, steps: [{ text: 'x', done: true }, { text: step, done: false }], done: false, remindOn: '', ...more });

test('pick one for me: date, then longest wait, then shortest step, and says why', () => {
  const day = '2026-12-27';
  const pick = (tasks, skipped) => { const got = pickTask(tasks, day, skipped); return got && [got.task.id, got.why]; };
  const late = job('late', '2026-12-20', 5, 'aaaa');
  const now = job('now', day, 4, 'aaaa');
  const soon = job('soon', '2026-12-30', 3, 'aaaa');
  const old = job('old', '', 1, 'aaaaaaaa');
  const long = job('long', '', 2, 'aaaaaaaa');
  const short = job('short', '', 2, 'aa');
  const all = [short, long, old, soon, now, late];
  assert.deepEqual(pick(all), ['late', 'whyLate']);
  assert.deepEqual(pick(all, ['late']), ['now', 'whyToday']);
  assert.deepEqual(pick(all, ['late', 'now']), ['soon', 'whyDate']);
  assert.deepEqual(pick(all, ['late', 'now', 'soon']), ['old', 'whyWaited']);
  assert.deepEqual(pick(all, ['late', 'now', 'soon', 'old']), ['short', 'whyShort']);
  assert.equal(pick(all, all.map((x) => x.id)), null);
  assert.deepEqual(pick([soon, job('same', '2026-12-30', 1, 'a')]), ['same', 'whyWaited']); // the date does not decide it
  assert.deepEqual(pick([long]), ['long', 'whyOnly']);
  assert.deepEqual(pick([job('before', '', undefined, 'aaaaaaaaa'), short]), ['before', 'whyWaited']); // saved by an older version
  assert.equal(pick([{ ...soon, done: true }, { ...late, remindOn: '2026-12-29' }]), null); // finished, or put off until later
});

test('small wins: counts each step on its day, forgives a mistaken tick, keeps seven days', () => {
  const state = loadState({}, 'en-IN');
  const [a, b] = [{ text: 'a', done: false }, { text: 'b', done: false }];
  tick(state, a, true, '2026-12-26');
  tick(state, a, true, '2026-12-27'); // already ticked
  tick(state, b, true, '2026-12-27');
  assert.deepEqual(state.wins, { '2026-12-26': 1, '2026-12-27': 1 });
  tick(state, a, false, '2026-12-27'); // comes off the day it was ticked
  assert.deepEqual(state.wins, { '2026-12-27': 1 });
  assert.deepEqual(a, { text: 'a', done: false });
  const row = lastSevenDays(state.wins, '2027-01-02');
  assert.deepEqual([row.length, row[0], row[6]], [7, { date: '2026-12-27', steps: 1 }, { date: '2027-01-02', steps: 0 }]);
  tick(state, a, true, '2027-01-03');
  assert.deepEqual(state.wins, { '2027-01-03': 1 });
  tick(state, b, false, '2027-01-03'); // its day is no longer kept
  assert.deepEqual(state.wins, { '2027-01-03': 1 });
});

test('tasks saved by an older version load with nothing lost', () => {
  const saved = { language: 'ta-IN', tasks: [{ id: '1', title: 'Old', steps: [{ text: 'a', done: true }], done: true, draftReply: 'Hi', replySentId: 'm1' }], timer: { taskId: '1' } };
  const state = loadState(JSON.parse(JSON.stringify(saved)), 'en-IN');
  assert.deepEqual(state, { ...saved, wins: {}, stamps: [] });
  tick(state, state.tasks[0].steps[0], false, '2026-12-27'); // ticked before wins were counted
  assert.deepEqual(state.wins, {});
  assert.deepEqual(loadState({}, 'hi-IN'), { language: 'hi-IN', tasks: [], timer: null, wins: {}, stamps: [] });
});

test('the road shows the stones nearest to the next step', () => {
  const kinds = (done, most) => nearStones(done, most).map((s) => `${s.number} ${s.kind}`);
  assert.deepEqual(kinds([true, false, false], 5), ['1 passed', '2 next', '3 ahead']);
  assert.deepEqual(kinds([true, true, true, false, false, false, false], 3), ['3 passed', '4 next', '5 ahead']);
  assert.deepEqual(kinds([true, true, true, true, true, true, false], 5), ['3 passed', '4 passed', '5 passed', '6 passed', '7 next']);
  assert.deepEqual(kinds([true, true], 3), ['1 passed', '2 passed']);
  assert.deepEqual(kinds([true, false, true, false], 5), ['1 passed', '2 next', '3 passed', '4 ahead']);
  assert.deepEqual(kinds([], 5), []);
});

test('writing on a running note is split evenly and shrinks to fit the paper', () => {
  const width = (text) => text.length * 10;
  assert.deepEqual(fitLines('Clean one corner', width).lines, ['Clean one', 'corner']);
  assert.equal(fitLines('Call the bank', width).size, 23);
  assert.deepEqual(fitLines('Unsplittablelongword', width).lines, ['Unsplittablelongword']);
  assert.ok(fitLines('Unsplittablelongword', width).size < 15);
});

const said = (answer) => post(checkin, { task, language: 'ta-IN', lastSaid: 'Have you found the number?', answer });

test('checkin: Prism decides, and only a sure answer ticks a step', async () => {
  fake.model = { intent: 'task_done', remind_on: '', say: 'Good' }; // the writer never overrules Prism
  for (const [choice, sure, intent, rest] of [['step_done', 0.7, 'step_done', { task_done: 0.2 }], ['task_done', 0.6, 'step_done', { step_done: 0.3 }], ['step_done', 0.6, 'other', { task_done: 0.1 }], ['step_done', 0.85, 'step_done'], ['step_done', 0.84, 'other'], ['task_done', 0.99, 'task_done'], ['task_done', 0.6, 'other'], ['stuck', 0.5, 'stuck'], ['later', 0.7, 'later'], ['later', 0.52, 'other'], ['other', 0.9, 'other']]) {
    fake.prism = [choice, sure, rest];
    assert.equal((await said('முடிஞ்சுது')).body.intent, intent, `${choice} ${sure}`);
  }
  const asked = JSON.parse(calls.find((c) => c.path === '/v2/systemone').body);
  assert.deepEqual(asked.state, { whole_task: 'Power bill', current_step: 'Find the number', helper_asked: 'Have you found the number?', person_answered: 'முடிஞ்சுது' });
  assert.deepEqual(Object.keys(asked.questions.pick.criteria), ['step_done', 'task_done', 'later', 'stuck', 'other']);
  assert.match(JSON.parse(calls.filter((c) => c.path === '/v2/chat/completions').at(-1).body).messages[0].content, /is some of it left/);
});

test('checkin: an echo never reaches Prism, and Prism being away does not stop the check-in', async () => {
  fake.model = { intent: 'step_done', remind_on: '', say: 'Good' };
  fake.prism = ['step_done', 1];
  await post(checkin, { task, language: 'en-IN', lastSaid: 'Have you found the consumer number on the bill?', answer: 'have you found the consumer number' });
  assert.ok(!paths().includes('/v2/systemone'));
  fake.prism = null;
  assert.equal((await said('Done')).body.intent, 'step_done');
});

test('checkin: "everything is finished" ticks one step and asks about the whole task', async () => {
  fake.model = { say: 'Good' };
  const answer = async (steps, extra = {}) => (await post(checkin, { task: { ...task, steps }, language: 'hi-IN', answer: 'सब हो गया', ...extra })).body;
  const two = [{ text: 'a', done: false }, { text: 'b', done: false }];
  fake.prism = ['step_done', 0.9];
  assert.equal((await answer(two)).ask_whole, undefined); // a plain "done"
  fake.everything = 0.9;
  for (const [choice, sure, rest] of [['step_done', 0.9], ['task_done', 0.6, { step_done: 0.3 }]]) {
    fake.prism = [choice, sure, rest];
    const { intent, say, ask_whole, voice } = await answer(two);
    assert.deepEqual({ intent, say, ask_whole, spoken: !!voice }, { intent: 'step_done', say: 'क्या पूरा काम हो गया?', ask_whole: true, spoken: true });
  }
  assert.equal((await answer(two.slice(1))).ask_whole, undefined); // the last step finishes the task anyway
  fake.prism = ['step_done', 0.6]; // not even sure of the step
  assert.deepEqual([(await answer(two)).intent, (await answer(two)).ask_whole], ['other', undefined]);
});

test('checkin: only a clear yes finishes the whole task', async () => {
  fake.model = { say: 'Good', remind_on: '' };
  const answer = async (extra) => (await post(checkin, { task, language: 'en-IN', lastSaid: 'Is the whole task finished?', whole: 'asked', ...extra })).body;
  for (const [choice, sure, intent, again] of [['yes', 0.95, 'task_done'], ['yes', 0.84, 'other', true], ['unclear', 0.9, 'other', true], ['left', 0.6, 'other'], ['stuck', 0.6, 'stuck'], ['later', 0.8, 'later'], ['later', 0.5, 'other', true]]) {
    fake.prism = [choice, sure];
    const r = await answer({ answer: 'hmm' });
    assert.deepEqual([r.intent, r.ask_whole], [intent, again], `${choice} ${sure}`);
  }
  fake.prism = ['yes', 1];
  assert.equal((await answer({ answer: 'The whole task is finished' })).intent, 'task_done');
  assert.match(JSON.parse(calls.filter((c) => c.path === '/v2/chat/completions').at(-1).body).messages[1].content, /"current_step":"none"/); // the praise names no leftover step
  assert.equal((await answer({ answer: 'is the whole task finished' })).intent, 'other'); // the microphone heard the question
  fake.prism = null; // Prism is away: an answer finishes nothing, the buttons still work
  assert.deepEqual([(await answer({ answer: 'yes' })).intent, (await answer({ answer: 'Yes', whole: 'yes' })).intent, (await answer({ answer: 'Not yet.', whole: 'no' })).intent], ['other', 'task_done', 'other']);
});

test('backup: another model answers when 105B is down or gives nothing usable twice', async () => {
  const good = { kind: 'message', title: 'Message', body: 'Hi', items: [] };
  const models = () => calls.map((c) => JSON.parse(c.body)).map((b) => b.model);
  fake.model = good;
  fake.down = 503;
  assert.equal((await post(help, { task, language: 'en-IN' })).code, 200);
  assert.deepEqual(models(), ['sarvam-105b', 'gemma4']);
  assert.equal(JSON.parse(calls[1].body).reasoning_effort, undefined);
  calls = [];
  fake.down = 0;
  fake.model = [null, null, good];
  assert.equal((await post(help, { task, language: 'en-IN' })).code, 200);
  assert.deepEqual(models(), ['sarvam-105b', 'sarvam-105b', 'gemma4']);
  calls = [];
  fake.down = 429; // too many calls: another model would only add to them
  assert.equal((await post(help, { task, language: 'en-IN' })).code, 502);
  assert.deepEqual(models(), ['sarvam-105b']);
});

test('draft: translation keeps blanks, emails, links and numbers', async () => {
  const text = 'Hi [your name], pay ₹1,840 at www.example.org or write to meena@example.org by [day].';
  const res = await post(draft, { action: 'translate', text, title: 'Rent', from: 'en-IN', language: 'hi-IN' });
  assert.deepEqual(res.body, { text: `«${text}»`, title: '«Rent»' });
  assert.equal(JSON.parse(calls[0].body).input, 'Hi [1], pay ₹1,840 at [2] or write to [3] by [4].');
  const asked = JSON.parse(calls[0].body);
  assert.deepEqual([asked.model, asked.source_language_code, asked.target_language_code], ['sarvam-translate:v1', 'en-IN', 'hi-IN']);
  fake.translate = () => '[४] १,८४० [२] [३] [१]'; // moved about, in Hindi digits
  assert.equal(await translateDraft(text, 'en-IN', 'hi-IN'), '[day] १,८४० www.example.org meena@example.org [your name]');
  for (const bad of ['[1] ₹1,804 [2] [3] [4]', '[1] ₹1,840 [2] [3]', '[1] [1] ₹1,840 [2] [3] [4]', '[1] ₹1,840 [2] [3] [4] 98400', '[1] ₹1,840 [2] [3] [4] 12', '']) {
    fake.translate = () => bad;
    const lost = await post(draft, { action: 'translate', text, from: 'en-IN', language: 'hi-IN' });
    assert.equal(lost.code, 502, bad);
    assert.match(lost.body.error, /^The translation lost/);
  }
});

test('draft: dictation is returned to be checked, and bad input never reaches Sarvam', async () => {
  const audio = { audio: 'aGk=', audioType: 'audio/webm;codecs=opus' };
  assert.deepEqual((await post(draft, { action: 'dictate', language: 'ta-IN', ...audio })).body, { text: 'Tidy words.' });
  assert.equal(calls[0].body.get('language_code'), 'ta-IN');
  fake.dictate = ' ';
  assert.equal((await post(draft, { action: 'dictate', language: 'ta-IN', ...audio })).code, 422);
  calls = [];
  for (const body of [{}, { action: 'dictate', language: 'xx', ...audio }, { action: 'dictate', language: 'ta-IN', audio: 'aGk=', audioType: 'video/mp4' }, { action: 'translate', text: 'a', from: 'en-IN', language: 'en-IN' },
    { action: 'translate', text: 'a'.repeat(2001), from: 'en-IN', language: 'ta-IN' }, { action: 'translate', text: ' ', from: 'en-IN', language: 'ta-IN' }, { action: 'translate', text: 'a', from: 'toString', language: 'ta-IN' }]) {
    assert.equal((await post(draft, body)).code, 400);
  }
  process.env.DAILY_TALKS = '0';
  assert.equal((await post(draft, { action: 'translate', text: 'a', from: 'en-IN', language: 'ta-IN' })).code, 429);
  assert.equal((await post(draft, { action: 'dictate', language: 'ta-IN', ...audio })).code, 429);
  delete process.env.DAILY_TALKS;
  assert.equal(calls.length, 0);
});

test('phone numbers as people in India write them', async () => {
  const { findEmail, findPhone, readPhone } = await import('./public/reach.mjs');
  const is = (written, kind, dial, whatsapp) => assert.deepEqual(readPhone(written), kind && { kind, dial, ...(whatsapp && { whatsapp }) }, written);
  for (const same of ['9876543210', '98765 43210', '+91 98765-43210', '+919876543210', '919876543210', '09876543210', '0091 9876543210', '९८७६५४३२१०', '௯௮௭௬௫௪௩௨௧௦']) is(same, 'mobile', '+919876543210', '919876543210');
  is('044-2345 6789', 'landline', '+914423456789');
  is('080 2345 6789', 'landline', '+918023456789');
  is('+91 80 2345 6789', 'landline', '+918023456789');
  is('0821-2345678', 'landline', '+918212345678');
  is('1800 123 4567', 'free', '18001234567');
  is('1800-425-425', 'free', '1800425425');
  is('1860 500 5555', 'free', '18605005555');
  is('1912', 'short', '1912');
  is('+1 415 555 0132', 'abroad', '+14155550132', '14155550132');
  for (const wrong of ['', '98765', '12', '98765432101234', 'call me', '0000000000']) assert.equal(readPhone(wrong), null, wrong);
  assert.equal(findPhone('Call the plumber on 98765 43210 by 2026-12-31 for ₹1,840'), '98765 43210');
  assert.equal(findPhone('Consumer number 9876543210, due 31/12/2026'), '');
  assert.equal(findPhone('Mobile 9876543210\nHelpline 1800 425 4250'), '1800 425 4250');
  assert.equal(findPhone('Ravi 9876543210, Meena 9123456780'), ''); // which one is not for us to guess
  assert.equal(findEmail('Write to Office@school.example.'), 'office@school.example');
  assert.equal(findEmail('a@b.in or c@d.in'), '');
});

test('links for WhatsApp, email and calls carry every character', async () => {
  const { callLink, emailLink, readPhone, whatsappLink } = await import('./public/reach.mjs');
  const text = 'வணக்கம் & नमस्ते?\n#1: 100% + “हाँ” 🙏';
  const link = new URL(whatsappLink(text, readPhone('98765 43210')));
  assert.equal(link.origin + link.pathname, 'https://wa.me/919876543210');
  assert.equal(link.searchParams.get('text'), text);
  assert.equal(new URL(whatsappLink(text, null)).pathname, '/');
  assert.equal(new URL(whatsappLink(text, readPhone('044-23456789'))).pathname, '/'); // a landline has no WhatsApp
  const long = 'क'.repeat(2000);
  assert.equal(new URL(whatsappLink(long, null)).searchParams.get('text'), long);
  assert.equal(callLink(readPhone('1800 425 4250')), 'tel:18004254250');
  const mail = emailLink({ to: 'a+b@school.example', subject: 'फ़ीस & more', text }, 30000);
  assert.ok(mail.link.startsWith('mailto:a%2Bb@school.example?subject='));
  const parts = Object.fromEntries(mail.link.split('?')[1].split('&').map((x) => x.split('=').map(decodeURIComponent)));
  assert.deepEqual(parts, { subject: 'फ़ीस & more', body: text.replace('\n', '\r\n') });
  const cut = emailLink({ to: '', subject: 'x', text: long }, 1900);
  assert.deepEqual([cut.cut, cut.link], [true, 'mailto:?subject=x']);
  assert.doesNotThrow(() => whatsappLink('cut \ud83d', null));
});

test('the calendar file keeps the right day, reminds twice and moves when it is added again', async () => {
  const { googleLink, makeIcs, nextDay } = await import('./public/calendar.mjs');
  const title = 'बिजली का बिल भरना है, ऑनलाइन; या दुकान पर जाकर पैसे देने हैं और रसीद लेनी है';
  const file = makeIcs({ id: 'abc', title, date: '2026-12-31', about: 'Line one\nLine two', sequence: 2, now: new Date('2026-12-27T10:00:00Z') });
  for (const line of file.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(!/[^\r]\n/.test(file), 'every line ends the way the standard asks');
  const whole = file.replaceAll('\r\n ', '').split('\r\n');
  for (const line of ['UID:abc', 'SEQUENCE:2', 'DTSTAMP:20261227T100000Z', 'DTSTART;VALUE=DATE:20261231', 'DTEND;VALUE=DATE:20270101', 'TRIGGER:-PT5H', 'TRIGGER:PT8H',
    'DESCRIPTION:Line one\\nLine two', 'SUMMARY:' + title.replace(',', '\\,').replace(';', '\\;')]) assert.ok(whole.includes(line), line);
  assert.equal(nextDay('2028-02-28'), '2028-02-29');
  const link = new URL(googleLink({ title, date: '2026-12-31', about: 'Pay & keep the receipt' }));
  assert.equal(link.searchParams.get('dates'), '20261231/20270101');
  assert.equal(link.searchParams.get('text'), title);
  assert.equal(link.searchParams.get('details'), 'Pay & keep the receipt');
});
