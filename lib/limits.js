// Protects the Sarvam credits once Chaser is on a public link.
// The counts live in memory, so each running server instance keeps its own and a restart clears them.
// They cap normal use. The Vercel firewall rule in the README caps how fast one visitor can call the API.
import { indiaDate } from './sarvam.js';

const limits = {
  documents: () => Number(process.env.DAILY_DOCUMENTS || 60),
  talks: () => Number(process.env.DAILY_TALKS || 400),
  lines: () => Number(process.env.DAILY_LINES || 600), // what is heard during a call, checked for distress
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

// Calls cost far more than anything else: at most two minutes each, one at a time and three a day for a visitor, 15 a day in all.
const CALL_MS = 130000, EACH = 3, ALL = () => Number(process.env.DAILY_CALLS || 15);
let callDay = '';
let calls = new Map(); // visitor, a random name from their browser, to { count, until }
export function startCall(visitor, now = Date.now()) {
  if (callDay !== indiaDate()) [callDay, calls] = [indiaDate(), new Map()];
  const mine = calls.get(visitor) || { count: 0, until: 0 };
  if (mine.until > now) return { code: 409, error: 'You’re already on a call. Try again in two minutes.' };
  if (mine.count >= EACH || [...calls.values()].reduce((sum, { count }) => sum + count, 0) >= ALL()) return { code: 429, error: 'That’s all the calls for today. Let’s talk here instead.' };
  calls.set(visitor, { count: mine.count + 1, until: now + CALL_MS });
  return null;
}
export function endCall(visitor, failed = false) {
  const mine = calls.get(visitor);
  if (mine) calls.set(visitor, { count: mine.count - (failed ? 1 : 0), until: 0 });
}

// Nudges go through Upstash QStash, whose free plan stops at 1,000 a day.
// The counts live in memory, so each server instance keeps its own and a restart clears them.
// The day's total has its own counter: a cancel from the page cannot prove its labels are real,
// so it lowers only that visitor's count; only a failed schedule (refundTotal = true) lowers the total.
const NUDGE_EACH = 6, NUDGE_ALL = () => Number(process.env.DAILY_NUDGES || 850);
let nudgeDay = '';
let nudges = new Map(); // visitor to count planned today
let nudgeTotal = 0;
export function planNudges(visitor, count) {
  const today = indiaDate();
  if (nudgeDay !== today) [nudgeDay, nudges, nudgeTotal] = [today, new Map(), 0];
  if (count <= 0) return null;
  const mine = nudges.get(visitor) || 0;
  if (mine + count > NUDGE_EACH || nudgeTotal + count > NUDGE_ALL()) {
    return { code: 429, error: 'That’s all the nudges for today.' };
  }
  nudges.set(visitor, mine + count);
  nudgeTotal += count;
  return null;
}
export function dropNudges(visitor, count, refundTotal = false) {
  if (nudgeDay !== indiaDate()) return;
  const drop = Math.max(0, count);
  const mine = nudges.get(visitor);
  if (mine) nudges.set(visitor, Math.max(0, mine - drop));
  if (refundTotal) nudgeTotal = Math.max(0, nudgeTotal - drop);
}
