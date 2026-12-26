// Protects the Sarvam credits once Chaser is on a public link.
// The counts live in memory, so each running server instance keeps its own and a restart clears them.
// They cap normal use. The Vercel firewall rule in the README caps how fast one visitor can call the API.
import { indiaDate } from './sarvam.js';

const limits = {
  documents: () => Number(process.env.DAILY_DOCUMENTS || 60),
  talks: () => Number(process.env.DAILY_TALKS || 400),
};
let day = '';
let used = {};

// Counts one use. Returns an error to send back when today's limit is reached.
export function overLimit(kind) {
  const today = indiaDate();
  if (day !== today) [day, used] = [today, {}];
  if ((used[kind] || 0) >= limits[kind]()) {
    return { code: 429, error: 'Chaser has reached its limit for today. Please try again tomorrow.' };
  }
  used[kind] = (used[kind] || 0) + 1;
  return null;
}
