// Fills in missing translations in public/strings, once, so visitors never wait or use credits for them.
//   node --env-file=.env scripts/translate.mjs hi ta
// Sentences go to Sarvam Translate. Short labels go to Sarvam 105B with a note on where they appear, because
// a word like "Later" means little on its own. 105B then checks every new sentence against the English, because
// Translate mixes polite and casual forms. Only missing keys are sent, so hand-made corrections stay.
// Add --review to check sentences that are already there.
import { readFile, writeFile } from 'node:fs/promises';
import { LANGUAGES, decide, sarvam } from '../lib/sarvam.js';

const REVIEW = process.argv.includes('--review');
const at = (name) => new URL(`../public/strings/${name}.json`, import.meta.url);
const english = JSON.parse(await readFile(at('en')));
const notes = JSON.parse(await readFile(new URL('label-notes.json', import.meta.url)));

// Names and gaps that must come back unchanged.
export const KEEP = /\{\w+\}|“Send it”|Gmail Sent|WhatsApp|Chaser|Sarvam AI|Sarvam 105B|Sarvam|Gmail|JPEG|PNG|PDF|MB/g;
export const kept = (text) => (text.match(KEEP) || []).sort().join('|');
const SCRIPTS = { hi: 'Devanagari', mr: 'Devanagari', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', bn: 'Bengali', gu: 'Gujarati', pa: 'Gurmukhi' };
// Right names and gaps, and really in the language's own script rather than copied English.
const good = (key, text, code) => !!text?.trim() && kept(text) === kept(english[key]) &&
  new RegExp(`\\p{Script=${SCRIPTS[code.slice(0, 2)]}}`, 'u').test(text);

// One sentence per line, up to 1,500 characters at a time (the limit is 2,000), to stay inside the rate limit.
async function sentences(keys, code) {
  const masks = keys.map(() => []);
  const input = keys.map((key, i) => english[key].replace(KEEP, (word) => `[${masks[i].push(word)}]`)).join('\n');
  const { translated_text: out } = await sarvam('/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input, source_language_code: 'en-IN', target_language_code: code, model: 'sarvam-translate:v1' }),
  });
  const lines = out.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length !== keys.length) throw new Error(`${lines.length} lines came back for ${keys.length}`);
  return { sent: input.length, texts: lines.map((line, i) => line.replace(/\[(\d+)\]/g, (gap, n) => masks[i][n - 1] ?? gap)) };
}

async function labels(keys, code) {
  const list = keys.map((key) => `${key}: "${english[key]}" (${notes[key]})`).join('\n');
  return decide(
    'labels',
    Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
    `You translate the labels of a phone app into ${LANGUAGES[code]}. The app helps people finish tasks they keep putting off. ` +
      `Use short, everyday ${LANGUAGES[code]} that people really say, in its own script, and speak to the user politely. ` +
      'The note in brackets explains where a label appears: use it to choose the right meaning, but do not translate the note. ' +
      'Keep names in curly brackets, such as {count}, and the words Gmail and PDF exactly as they are.',
    `${list}\nReply with an object that has each name above and its ${LANGUAGES[code]} label. Do not copy the English or the notes.`,
    (r) => keys.every((key) => good(key, r[key], code)),
  );
}

const tidy = (text) => text.trim().replace(/"([^"]*)"/g, '“$1”').replace(/\.\.\.$/, '…');

async function review(keys, code, have) {
  const list = keys.map((key) => `${key}\n  English: ${english[key]}\n  Draft: ${have[key]}`).join('\n');
  return decide(
    'review',
    Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
    `You are a careful ${LANGUAGES[code]} editor. Chaser is a phone app that helps people finish tasks they keep putting off. ` +
      `For each entry, compare the ${LANGUAGES[code]} draft with the English and return the final ${LANGUAGES[code]} text. ` +
      'Fix wrong meanings, missing parts and stiff or literal wording. Always use the polite form of "you", never the casual one. ' +
      'Avoid words that show whether the user or the app is a man or a woman. Keep it short and natural, as people really speak. ' +
      'Copy names in curly brackets, such as {title}, and Chaser, Sarvam AI, Sarvam 105B, Gmail, Gmail Sent, “Send it”, JPEG, PNG, PDF and MB exactly.',
    `${list}\nReply with an object that has each name above and only its final ${LANGUAGES[code]} text.`,
    (r) => keys.every((key) => good(key, r[key], code)),
  );
}

// Runs a batch, and splits it in two when the answer is unusable. Returns the keys that still fail.
async function inBatches(keys, size, run, have) {
  const failed = [];
  for (let i = 0; i < keys.length; i += size) {
    const batch = keys.slice(i, i + size);
    try { Object.assign(have, await run(batch)); } catch {
      if (batch.length > 1) failed.push(...await inBatches(batch, Math.ceil(batch.length / 2), run, have)); else failed.push(...batch);
    }
  }
  return failed;
}

async function translate(name) {
  const code = Object.keys(LANGUAGES).find((l) => l.startsWith(name + '-'));
  const have = JSON.parse(await readFile(at(name)).catch(() => '{}'));
  const missing = Object.keys(english).filter((key) => !good(key, have[key], code));
  let sent = 0;
  const short = missing.filter((key) => notes[key]);
  await inBatches(short, 13, (keys) => labels(keys, code), have);
  const long = missing.filter((key) => !notes[key]);
  const fresh = REVIEW ? Object.keys(english).filter((key) => !notes[key]) : [...long];
  while (long.length) {
    const keys = [];
    for (let size = 0; long.length && size + english[long[0]].length < 1500; size += english[keys.at(-1)].length + 1) keys.push(long.shift());
    // Lines sometimes come back joined together, so inBatches splits the batch and tries again.
    await inBatches(keys, keys.length, async (batch) => {
      const { sent: n, texts } = await sentences(batch, code);
      sent += n;
      return Object.fromEntries(batch.map((key, i) => [key, texts[i]]).filter(([key, text]) => good(key, text, code)));
    }, have);
  }
  const unchecked = await inBatches(fresh.filter((key) => have[key]), 11, (keys) => review(keys, code, have), have);
  const failed = Object.keys(english).filter((key) => !good(key, have[key], code));
  const ordered = Object.fromEntries(Object.keys(english).filter((key) => !failed.includes(key)).map((key) => [key, tidy(have[key])]));
  await writeFile(at(name), JSON.stringify(ordered, null, 2) + '\n');
  console.log(`${name}: ${Object.keys(ordered).length}/${Object.keys(english).length} keys, ${sent} characters to Sarvam Translate (Rs ${(sent * 0.002).toFixed(2)})`);
  if (failed.length) console.log(`  still missing (English is shown): ${failed}`);
  if (unchecked.length) console.log(`  not reviewed: ${unchecked}`);
}

const names = process.argv.slice(2).filter((name) => SCRIPTS[name]);
if (process.argv[1]?.endsWith('translate.mjs')) for (const name of names) await translate(name);
