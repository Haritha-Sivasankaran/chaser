import { LANGUAGES, endpoint, listen, speak } from '../lib/sarvam.js';
import { overLimit } from '../lib/limits.js';

export default endpoint(async ({ action, message, language, audio, audioType = '' }) => {
  if (action === 'preview') {
    if (!Object.hasOwn(LANGUAGES, language) || typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return { code: 400, error: 'Enter a reply and choose a listed language.' };
    }
    return overLimit('talks') || { voice: await speak(message, language) };
  }

  const type = typeof audioType === 'string' ? audioType.split(';')[0] : '';
  if (action !== 'approve' || typeof audio !== 'string' || !audio || !/^audio\/[\w.+-]+$/.test(type)) {
    return { code: 400, error: 'Record an approval in a supported audio format.' };
  }
  const over = overLimit('talks');
  if (over) return over;
  const heard = (await listen(Buffer.from(audio, 'base64'), type, 'en-IN')).trim();
  return { heard, approved: /^send it[.!?]?$/i.test(heard) };
});
