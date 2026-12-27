// VAPID keys, signed callbacks and HTTP calls for Web Push nudges scheduled through Upstash QStash.
// Keys are derived from QSTASH_TOKEN so no database or extra secret is needed.
import { createECDH, createHmac, createPrivateKey, hkdfSync, sign as cryptoSign, timingSafeEqual } from 'node:crypto';

const P256_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const PUSH_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];
const SIX_DAYS = 6 * 86400; // QStash's free plan caps delay at 7 days, so longer nudges hop in 6-day steps
const LABEL = /^[a-f0-9]{24}$/;
const DEFAULT_HOST = 'chaser-henna.vercel.app';
const DEFAULT_BASE = 'https://qstash.upstash.io';
const keyCache = new Map();

export const isLabel = (value) => typeof value === 'string' && LABEL.test(value);

// Same token always produces the same VAPID key pair and HMAC secret, cached in memory.
export function keys(token = process.env.QSTASH_TOKEN) {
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

function qstashBase() {
  const raw = process.env.QSTASH_URL;
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === 'https:' && !url.username && !url.password && url.hostname.endsWith('.upstash.io')) {
        return url.origin;
      }
    } catch {}
  }
  return DEFAULT_BASE;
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
  const token = process.env.QSTASH_TOKEN;
  const { secret } = keys(token);
  const sig = sign(secret, { push, at, label });
  const notBefore = Math.min(at, Math.floor(Date.now() / 1000) + SIX_DAYS);
  const res = await fetch(`${qstashBase()}/v2/publish/${callbackUrl()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Upstash-Method': 'POST',
      'Upstash-Retries': '1',
      'Upstash-Label': label,
      'Upstash-Not-Before': String(notBefore),
    },
    body: JSON.stringify({ action: 'send', push, at, label, sig }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(new Error(`QStash publish returned ${res.status}.`), { status: res.status });
}

// Cancels only valid 24-hex labels (at most 20). Calling DELETE /v2/messages with no label wipes the whole account.
export async function cancel(labels) {
  if (!Array.isArray(labels)) return 0;
  const valid = [...new Set(labels.filter(isLabel))].slice(0, 20);
  if (!valid.length) return 0;
  const query = `${valid.map((label) => `label=${label}`).join('&')}&async=true`;
  const res = await fetch(`${qstashBase()}/v2/messages?${query}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${process.env.QSTASH_TOKEN}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(new Error(`QStash cancel returned ${res.status}.`), { status: res.status });
  return valid.length;
}
