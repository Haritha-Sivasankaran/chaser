// VAPID keys, signed callbacks and HTTP calls for Web Push nudges scheduled through Upstash QStash.
// Keys are derived from QSTASH_TOKEN so no database or extra secret is needed.
import { createECDH, createHmac, createPrivateKey, hkdfSync, sign as cryptoSign, timingSafeEqual } from 'node:crypto';

const P256_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const PUSH_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];
const SIX_DAYS = 6 * 86400; // QStash's free plan caps delay at 7 days, so longer nudges hop in 6-day steps
const LABEL = /^[a-f0-9]{24}$/;
const DEFAULT_HOST = 'chaser-henna.vercel.app';
const QSTASH_BASES = [
  'https://qstash.upstash.io',
  'https://qstash-us-east-1.upstash.io',
  'https://qstash-eu-central-1.upstash.io',
];
const QSTASH_TIMEOUT_MS = 8000;
const RETRY_STATUSES = new Set([401, 403, 404]);
const keyCache = new Map();
// A value pasted with quotes or spaces around it still works.
const setting = (name) => (process.env[name] || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
export const pushToken = () => setting('QSTASH_TOKEN');
const baseCache = new Map();

export const isLabel = (value) => typeof value === 'string' && LABEL.test(value);

// Same token always produces the same VAPID key pair and HMAC secret, cached in memory.
export function keys(token = pushToken()) {
  if (!token || typeof token !== 'string') throw new Error('Missing push token.');
  if (keyCache.has(token)) return keyCache.get(token);

  const rawScalar = Buffer.from(hkdfSync('sha256', token, '', 'chaser-vapid-v1', 48));
  const scalar = (BigInt(`0x${rawScalar.toString('hex')}`) % (P256_ORDER - 1n)) + 1n;
  const d = Buffer.from(scalar.toString(16).padStart(64, '0'), 'hex');

  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  const point = ecdh.getPublicKey(); // 65-byte uncompressed point: 0x04 || x || y

  const publicKey = point.toString('base64url');
  const privateKey = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: point.subarray(1, 33).toString('base64url'),
      y: point.subarray(33, 65).toString('base64url'),
      d: d.toString('base64url'),
    },
    format: 'jwk',
  });
  const secret = Buffer.from(hkdfSync('sha256', token, '', 'chaser-nudge-hmac-v1', 32));
  const made = { publicKey, privateKey, secret };
  keyCache.set(token, made);
  return made;
}

// Allow only known browser push services over plain HTTPS with no credentials or port.
export function pushHost(address) {
  if (typeof address !== 'string' || address.length > 1000) return false;
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    if (/^https:\/\/[^/?#]*:/i.test(address)) return false; // also reject explicit :443
    const host = url.hostname;
    return host === 'fcm.googleapis.com' || PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function sign(secret, { push, at, label }) {
  return createHmac('sha256', secret).update(JSON.stringify([push, at, label])).digest('base64url');
}

export function verify(secret, body) {
  if (!secret || !body || typeof body !== 'object') return false;
  const { push, at, label, sig } = body;
  if (typeof push !== 'string' || !Number.isInteger(at) || typeof label !== 'string' || typeof sig !== 'string') return false;
  try {
    const expected = Buffer.from(sign(secret, { push, at, label }));
    const actual = Buffer.from(sig);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function qstashEnvBase() {
  const raw = setting('QSTASH_URL');
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.hostname.endsWith('.upstash.io') &&
      url.hostname.length > '.upstash.io'.length
    ) {
      return url.origin;
    }
  } catch {}
  return null;
}

function qstashBases(cacheKey, envBase) {
  const remembered = baseCache.get(cacheKey);
  const list = [];
  if (remembered) list.push(remembered);
  if (envBase) list.push(envBase);
  list.push(...QSTASH_BASES);
  return [...new Set(list)];
}

const shortHost = (base) => new URL(base).hostname.replace(/\.upstash\.io$/i, '');

function cleanReason(raw, token) {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/\s+/g, ' ');
  const lowerToken = typeof token === 'string' && token ? token.toLowerCase() : '';
  if (lowerToken && lowerToken.includes(' ')) {
    text = text.replace(new RegExp(lowerToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
  }
  const kept = [];
  for (const part of text.split(' ')) {
    if (!part) continue;
    const lower = part.toLowerCase();
    if (lower.includes('http') || part.includes('@')) continue;
    if (lowerToken && lower.includes(lowerToken)) continue;
    if (/[a-z0-9]{16,}/i.test(part)) continue;
    const cleaned = part.replace(/[^A-Za-z0-9.,:'-]+/g, ' ').trim();
    if (cleaned) kept.push(cleaned);
  }
  return kept.join(' ').replace(/\s+/g, ' ').slice(0, 120).trim();
}

async function readWithSignal(promise, signal) {
  if (signal.aborted) return null;
  let onAbort;
  const aborted = new Promise((resolve) => {
    onAbort = () => resolve(null);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([promise, aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

async function readErrorReason(res, token, signal) {
  try {
    let data = null;
    if (typeof res?.json === 'function') {
      data = await readWithSignal(res.json(), signal);
    } else if (typeof res?.text === 'function') {
      const text = await readWithSignal(res.text(), signal);
      if (typeof text === 'string' && text) data = JSON.parse(text);
    }
    return typeof data?.error === 'string' ? cleanReason(data.error, token) : '';
  } catch {
    return '';
  }
}

// Single QStash request helper for publish and cancel with region fallback on 401/403/404 only.
async function qstashRequest(token, path, init, action) {
  if (!token || typeof token !== 'string') throw new Error('Missing push token.');
  const envBase = qstashEnvBase();
  const cacheKey = `${token}\0${envBase || ''}`;
  const bases = qstashBases(cacheKey, envBase);
  const signal = AbortSignal.timeout(QSTASH_TIMEOUT_MS);
  const hosts = [];
  let lastStatus = 0;
  let lastReason = '';

  for (const base of bases) {
    if (signal.aborted) {
      const err = signal.reason || Object.assign(new Error(`QStash ${action} timed out.`), { name: 'TimeoutError' });
      if (hosts.length) throw Object.assign(new Error(`QStash ${action} timed out.`), { name: err.name || 'TimeoutError', hosts });
      throw err;
    }
    const host = shortHost(base);
    let res;
    try {
      res = await fetch(`${base}${path}`, {
        ...init,
        headers: {
          ...init?.headers,
          Authorization: `Bearer ${token}`,
        },
        redirect: 'error',
        signal,
      });
    } catch (err) {
      if (hosts.length) throw Object.assign(new Error(`QStash ${action} failed.`), { name: err?.name || 'Error', hosts });
      throw err;
    }

    if (res.ok) {
      baseCache.set(cacheKey, base);
      return res;
    }

    lastStatus = res.status;
    hosts.push(`${host}:${res.status}`);
    const reason = await readErrorReason(res, token, signal);
    if (reason) lastReason = reason;

    if (!RETRY_STATUSES.has(res.status)) break;
  }

  const detail = lastReason ? `: ${lastReason}` : '';
  const err = new Error(`QStash ${action} returned ${lastStatus} (${hosts.join(', ')})${detail}.`);
  throw Object.assign(err, { status: lastStatus, hosts, reason: lastReason });
}

function callbackUrl() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return `https://${host || DEFAULT_HOST}/api/nudge`;
}

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

// Sends an empty Web Push signed with VAPID; the browser's service worker writes the words.
export async function sendPush(push) {
  const { publicKey, privateKey } = keys();
  const claims = {
    aud: new URL(push).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: `https://${DEFAULT_HOST}`,
  };
  const unsigned = `${b64url({ typ: 'JWT', alg: 'ES256' })}.${b64url(claims)}`;
  const signature = cryptoSign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const res = await fetch(push, {
    method: 'POST',
    headers: {
      TTL: '14400',
      Urgency: 'normal',
      Authorization: `vapid t=${unsigned}.${signature}, k=${publicKey}`,
    },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  return res.status;
}

// Schedules a signed callback to ourselves; times past 6 days hop in 6-day steps with the same label.
export async function schedule({ push, at, label }) {
  const token = pushToken();
  const { secret } = keys(token);
  const sig = sign(secret, { push, at, label });
  const notBefore = Math.min(at, Math.floor(Date.now() / 1000) + SIX_DAYS);
  await qstashRequest(token, `/v2/publish/${callbackUrl()}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Upstash-Method': 'POST',
      'Upstash-Retries': '1',
      'Upstash-Label': label,
      'Upstash-Not-Before': String(notBefore),
    },
    body: JSON.stringify({ action: 'send', push, at, label, sig }),
  }, 'publish');
}

// Cancels only valid 24-hex labels (at most 20). Calling DELETE /v2/messages with no label wipes the whole account.
export async function cancel(labels) {
  if (!Array.isArray(labels)) return 0;
  const valid = [...new Set(labels.filter(isLabel))].slice(0, 20);
  if (!valid.length) return 0;
  const query = `${valid.map((label) => `label=${label}`).join('&')}&async=true`;
  await qstashRequest(pushToken(), `/v2/messages?${query}`, {
    method: 'DELETE',
  }, 'cancel');
  return valid.length;
}
