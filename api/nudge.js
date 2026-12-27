// Server side of nudges when Chaser is closed: hands out our VAPID public key, schedules and cancels
// QStash callbacks, and sends an empty Web Push when QStash calls back. Keeps no database.
import { randomBytes } from 'node:crypto';
import { endpoint } from '../lib/sarvam.js';
import { dropNudges, planNudges } from '../lib/limits.js';
import { cancel, isLabel, keys, pushHost, pushToken, schedule, sendPush, verify } from '../lib/push.js';

const VISITOR = /^[a-z0-9-]{16,40}$/i;
const NINETY_DAYS = 90 * 86400;
const SIX_HOURS = 6 * 3600;
const INVALID = { code: 400, error: 'That nudge isn’t valid.' };
const FAILED = { code: 502, error: 'The nudge couldn’t be set. Please try again.' };
const statusNote = (err) => {
  const head = err?.status ? `status ${err.status}` : (err?.name || 'error');
  const parts = [head];
  if (Array.isArray(err?.hosts) && err.hosts.length) parts.push(err.hosts.join(', '));
  if (err?.reason) parts.push(err.reason);
  return ` (${parts.join('; ')})`;
};

export default endpoint(async (body) => {
  try {
    if (!pushToken()) {
      console.error('Nudges are off: QSTASH_TOKEN is not set.');
      return { code: 503, error: 'Nudges are switched off just now.' };
    }
    if (process.env.NUDGES_OFF) {
      return { code: 503, error: 'Nudges are switched off just now.' };
    }
    const input = body && typeof body === 'object' ? body : {};
    const { action } = input;

    if (action === 'key') return { key: keys().publicKey };

    if (action === 'plan') {
      const { visitor, push, times, cancel: drop } = input;
      const now = Math.floor(Date.now() / 1000);
      if (typeof visitor !== 'string' || !VISITOR.test(visitor)) return INVALID;
      if (!pushHost(push)) return INVALID;
      if (!Array.isArray(times) || times.length > 6 || new Set(times).size !== times.length) return INVALID;
      if (!times.every((at) => Number.isInteger(at) && at >= now + 30 && at <= now + NINETY_DAYS)) return INVALID;
      if (drop !== undefined && (!Array.isArray(drop) || drop.length > 20 || !drop.every(isLabel))) return INVALID;

      if (drop?.length) {
        try {
          dropNudges(visitor, await cancel(drop));
        } catch (err) {
          console.error(`Nudge cancel failed${statusNote(err)}.`);
          return FAILED;
        }
      }

      if (!times.length) return { planned: [] };
      const over = planNudges(visitor, times.length);
      if (over) return over;

      const host = new URL(push).hostname;
      const planned = [];
      try {
        for (const at of times) {
          const label = randomBytes(12).toString('hex');
          await schedule({ push, at, label });
          planned.push({ at, label });
        }
        return { planned };
      } catch (err) {
        console.error(`Nudge schedule failed for ${host}${statusNote(err)}.`);
        if (planned.length) {
          await cancel(planned.map((item) => item.label)).catch((cancelErr) =>
            console.error(`Nudge rollback failed for ${host}${statusNote(cancelErr)}.`),
          );
        }
        dropNudges(visitor, times.length, true);
        return FAILED;
      }
    }

    if (action === 'send') {
      const { push, at, label, sig } = input;
      if (!pushHost(push) || !verify(keys().secret, { push, at, label, sig })) {
        console.error('Nudge send rejected: invalid address or signature.');
        return { code: 401, error: 'That nudge isn’t valid.' };
      }
      const host = new URL(push).hostname;
      const now = Math.floor(Date.now() / 1000);
      if (now - at > SIX_HOURS) return { sent: false };
      if (at - now > 60) {
        try {
          await schedule({ push, at, label });
          return { again: true };
        } catch (err) {
          console.error(`Nudge reschedule failed for ${host}${statusNote(err)}.`);
          return FAILED;
        }
      }
      let status;
      try {
        status = await sendPush(push);
      } catch (err) {
        console.error(`Nudge push failed for ${host}${statusNote(err)}.`);
        return { code: 502, error: 'The nudge couldn’t be sent.' };
      }
      if (status >= 200 && status < 300) return { sent: true };
      if (status === 404 || status === 410) return { sent: false };
      console.error(`Nudge push failed for ${host} (status ${status}).`);
      return { code: 502, error: 'The nudge couldn’t be sent.' };
    }

    return INVALID;
  } catch (err) {
    console.error(`Nudge error (${err?.name || 'error'}).`);
    return FAILED;
  }
});
