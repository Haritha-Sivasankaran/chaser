// Records what each chaser says on the choice screen, with their own Bulbul voice, into public/voices.
// Run it again after changing a chaser's line or voice:  node --env-file=.env scripts/voices.mjs [language] [chaser]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { voiceOf } from '../lib/chasers.js';
import { LANGUAGES, speak } from '../lib/sarvam.js';

const [onlyLanguage, onlyChaser] = process.argv.slice(2);
const folder = new URL('../public/voices/', import.meta.url);
await mkdir(folder, { recursive: true });
for (const language of Object.keys(LANGUAGES)) {
  const short = language.slice(0, 2);
  if (onlyLanguage && short !== onlyLanguage) continue;
  const strings = JSON.parse(await readFile(new URL(`../public/strings/${short}.json`, import.meta.url), 'utf8'));
  for (const chaser of ['friend', 'amma', 'driver']) {
    if (onlyChaser && chaser !== onlyChaser) continue;
    const line = strings[`chaser${chaser[0].toUpperCase()}${chaser.slice(1)}Line`];
    await writeFile(new URL(`${short}-${chaser}.mp3`, folder), Buffer.from(await speak(line, language, voiceOf(chaser, language)), 'base64'));
    console.log(short, chaser);
  }
}
