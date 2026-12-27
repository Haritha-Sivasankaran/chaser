// Two helpers for the draft box: Sarvam Translate for another language, Dictate for saying it aloud.
// Both only suggest text. The page keeps the original and changes nothing until the person says so.
import { LANGUAGES, dictate, endpoint, translate } from '../lib/sarvam.js';
import { digits } from './help.js';
import { overLimit } from '../lib/limits.js';

// A blank, link or email address: Sarvam Translate once rewrote the name inside an email address.
const KEEP = /\[[^\[\]\n]{1,80}\]|https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
// Days, times and amounts, so two digits count too. A single digit may fairly become a word.
const NUMBER = /\p{Nd}(?:,?\p{Nd})+/gu;
const numbers = (text) => (text.match(NUMBER) || []).map(digits).sort().join();

// Those travel as [1], [2]... so they come back exactly as they were.
// Returns null if one of them, or a number of two digits or more was lost or changed on the way.
export async function translateDraft(text, from, to) {
  const kept = [];
  const sent = text.replace(KEEP, (part) => `[${kept.push(part)}]`);
  const back = await translate(sent, from, to);
  if (!back?.trim()) return null;
  const found = (back.match(/\[\p{Nd}+\]/gu) || []).map((mark) => digits(mark.slice(1, -1)));
  if (found.sort().join() !== kept.map((_, i) => String(i + 1)).sort().join() || numbers(back) !== numbers(sent)) return null;
  return back.replace(/\[(\p{Nd}+)\]/gu, (_, mark) => kept[digits(mark) - 1]);
}

export default endpoint(async ({ action, text, title = '', from, language, audio, audioType = '' }) => {
  if (!Object.hasOwn(LANGUAGES, language)) return { code: 400, error: 'Choose a listed language.' };
  if (action === 'translate') {
    if (typeof text !== 'string' || !text.trim() || text.length > 2000 || typeof title !== 'string' || title.length > 200 || !Object.hasOwn(LANGUAGES, from) || from === language) {
      return { code: 400, error: 'Write the draft and choose another language.' };
    }
    const over = overLimit('talks');
    if (over) return over;
    // The title becomes the subject of an email, so it changes language too.
    const [translated, newTitle] = await Promise.all([translateDraft(text, from, language), title.trim() ? translateDraft(title, from, language) : title]);
    return translated ? { text: translated, title: newTitle ?? title } : { code: 502, error: 'The translation lost a number or a blank, so I left it out. Try again.' };
  }
  const type = typeof audioType === 'string' ? audioType.split(';')[0] : '';
  if (action !== 'dictate' || typeof audio !== 'string' || !audio || !/^audio\/[\w.+-]+$/.test(type)) {
    return { code: 400, error: 'That recording format is not supported.' };
  }
  const over = overLimit('talks');
  if (over) return over;
  const said = (await dictate(Buffer.from(audio, 'base64'), type, language))?.trim();
  return said ? { text: said.slice(0, 2000) } : { code: 422, error: 'I could not hear anything. Try again a little closer to the mic.' };
});
