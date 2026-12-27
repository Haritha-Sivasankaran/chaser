// Tests Web Push nudges against a fake fetch so no network call is made and no secret is used.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import nudge from './api/nudge.js';
import { cancel, keys, pushHost, sendPush, sign, verify } from './lib/push.js';
import { dropNudges, planNudges } from './lib/limits.js';

const TOKEN = 'qstash-test-token-do-not-leak';
const FCM = 'https://fcm.googleapis.com/fcm/send/example-endpoint';
const MOZILLA = 'https://updates.push.services.mozilla.com/wpush/v2/example';
const WINDOWS = 'https://wns2-bl2p.notify.windows.com/w/?token=example';
const APPLE = 'https://web.push.apple.com/example';
const ENV_KEYS = ['SARVAM_API_KEY', 'QSTASH_TOKEN', 'QSTASH_URL', 'NUDGES_OFF', 'VERCEL_PROJECT_PRODUCTION_URL', 'DAILY_NUDGES'];

const originalFetch = globalThis.fetch;
const originalError = console.error;
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

let calls, errors, fetchImpl, usedVisitors;

const nowSeconds = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  calls = [];
  errors = [];
  usedVisitors = new Set();
  fetchImpl = null;
  process.env.SARVAM_API_KEY = 'fake';
  process.env.QSTASH_TOKEN = TOKEN;
  delete process.env.QSTASH_URL;
  delete process.env.NUDGES_OFF;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.DAILY_NUDGES;
  console.error = (...args) => errors.push(args.map(String).join(' '));
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    calls.push({ url: href, options });
    return fetchImpl ? fetchImpl(href, options) : { ok: true, status: 200, json: async () => ({}) };
  };
});

afterEach(() => {
  for (const visitor of usedVisitors) dropNudges(visitor, 20, true);
  globalThis.fetch = originalFetch;
  console.error = originalError;
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  for (const line of errors) assert.ok(!line.includes(TOKEN), 'console.error leaked the token');
});

async function post(body) {
  if (body?.action === 'plan' && typeof body.visitor === 'string') usedVisitors.add(body.visitor);
  const res = { status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  await nudge({ method: 'POST', body }, res);
  assert.ok(!JSON.stringify(res.body).includes(TOKEN), 'response leaked the token');
  return res;
}

test('keys are deterministic per token, differ across tokens, and VAPID JWT verifies', async () => {
  const first = keys(TOKEN);
  const second = keys(TOKEN);
  const other = keys('different-test-token');
  assert.equal(first.publicKey, second.publicKey);
  assert.equal(first.secret.equals(second.secret), true);
  assert.equal(first.secret.length, 32);
  assert.notEqual(first.publicKey, other.publicKey);
  assert.equal(first.secret.equals(other.secret), false);

  const status = await sendPush(FCM);
  assert.equal(status, 200);
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, FCM);
  assert.equal(options.method, 'POST');
  assert.equal(options.body, undefined);
  assert.equal(options.headers.TTL, '14400');
  assert.equal(options.headers.Urgency, 'normal');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);

  const match = options.headers.Authorization.match(/^vapid t=([^,]+), k=([^,]+)$/);
  assert.ok(match);
  const [, jwt, pubB64] = match;
  assert.equal(pubB64, first.publicKey);
  const [headB64, claimsB64, sigB64] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(headB64, 'base64url').toString()), { typ: 'JWT', alg: 'ES256' });
  const claims = JSON.parse(Buffer.from(claimsB64, 'base64url').toString());
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.sub, 'https://chaser-henna.vercel.app');
  const now = nowSeconds();
  assert.ok(claims.exp >= now + 12 * 3600 - 10 && claims.exp <= now + 12 * 3600 + 10);

  const point = Buffer.from(pubB64, 'base64url');
  assert.equal(point.length, 65);
  assert.equal(point[0], 4);
  const pubKey = createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: point.subarray(1, 33).toString('base64url'),
      y: point.subarray(33, 65).toString('base64url'),
    },
    format: 'jwk',
  });
  assert.equal(
    cryptoVerify('sha256', Buffer.from(`${headB64}.${claimsB64}`), { key: pubKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sigB64, 'base64url')),
    true,
  );
});

test('pushHost accepts only valid push service URLs', () => {
  for (const good of [FCM, MOZILLA, WINDOWS, APPLE]) assert.equal(pushHost(good), true, good);
  for (const bad of [
    'http://fcm.googleapis.com/fcm/send/a',
    'https://fcm.googleapis.com:8443/fcm/send/a',
    'https://fcm.googleapis.com:443/fcm/send/a',
    'https://user:pass@fcm.googleapis.com/fcm/send/a',
    'https://user@fcm.googleapis.com/fcm/send/a',
    'https://fcm.googleapis.com.evil.example/fcm/send/a',
    'https://sub.fcm.googleapis.com/fcm/send/a',
    'https://push.services.mozilla.com/wpush/v2/a',
    'https://notify.windows.com/w/',
    'https://push.apple.com/a',
    `https://fcm.googleapis.com/${'a'.repeat(980)}`,
    'not a url',
    '',
    null,
    undefined,
    123,
    {},
  ]) {
    assert.equal(pushHost(bad), false, String(bad));
  }
});

test('plan calls QStash with the exact address, headers and signed body', async () => {
  const at = nowSeconds() + 3600;
  const res = await post({ action: 'plan', visitor: 'visitor-plan-00001', push: FCM, times: [at] });
  assert.equal(res.code, 200);
  assert.equal(res.body.planned.length, 1);
  const [{ at: gotAt, label }] = res.body.planned;
  assert.equal(gotAt, at);
  assert.match(label, /^[a-f0-9]{24}$/);

  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, 'https://qstash.upstash.io/v2/publish/https://chaser-henna.vercel.app/api/nudge');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.equal(options.headers['Upstash-Method'], 'POST');
  assert.equal(options.headers['Upstash-Retries'], '1');
  assert.equal(options.headers['Upstash-Label'], label);
  assert.equal(options.headers['Upstash-Not-Before'], String(at));

  const payload = JSON.parse(options.body);
  assert.equal(payload.action, 'send');
  assert.equal(payload.push, FCM);
  assert.equal(payload.at, at);
  assert.equal(payload.label, label);
  assert.equal(verify(keys(TOKEN).secret, payload), true);
});

test('nudges over 6 days away schedule at now + 6 days and hop with the same label', async () => {
  const now = nowSeconds();
  const at = now + 10 * 86400;
  const plannedRes = await post({ action: 'plan', visitor: 'visitor-hop-000001', push: FCM, times: [at] });
  assert.equal(plannedRes.code, 200);
  const firstNotBefore = Number(calls[0].options.headers['Upstash-Not-Before']);
  assert.ok(firstNotBefore >= now + 6 * 86400 - 5 && firstNotBefore <= now + 6 * 86400 + 5);

  const payload = JSON.parse(calls[0].options.body);
  calls = [];
  const hopRes = await post(payload);
  assert.equal(hopRes.code, 200);
  assert.deepEqual(hopRes.body, { again: true });
  assert.equal(calls.length, 1);
  const second = JSON.parse(calls[0].options.body);
  assert.equal(second.label, payload.label);
  assert.equal(second.at, at);
  assert.equal(calls[0].options.headers['Upstash-Label'], payload.label);
  const secondNotBefore = Number(calls[0].options.headers['Upstash-Not-Before']);
  assert.ok(secondNotBefore >= now + 6 * 86400 - 5 && secondNotBefore <= now + 6 * 86400 + 5);
});

test('send refuses any tampered push, time, label or signature', async () => {
  const at = nowSeconds();
  const label = '0123456789abcdef01234567';
  const sig = sign(keys(TOKEN).secret, { push: FCM, at, label });
  const badSig = sig.slice(0, -1) + (sig.endsWith('a') ? 'b' : 'a');

  for (const body of [
    { action: 'send', push: MOZILLA, at, label, sig },
    { action: 'send', push: FCM, at: at + 1, label, sig },
    { action: 'send', push: FCM, at, label: 'fedcba9876543210fedcba98', sig },
    { action: 'send', push: FCM, at, label, sig: badSig },
    { action: 'send', push: FCM, at, label, sig: 'short' },
    { action: 'send', push: FCM, at, label, sig: 123 },
  ]) {
    const res = await post(body);
    assert.equal(res.code, 401);
    assert.equal(res.body.error, 'That nudge isn’t valid.');
  }
  assert.equal(calls.length, 0);
  assert.equal(verify(keys(TOKEN).secret, null), false);
  assert.equal(verify(keys(TOKEN).secret, { push: 1, at, label, sig }), false);
  assert.equal(verify(keys(TOKEN).secret, { push: FCM, at: String(at), label, sig }), false);
});

test('send skips nudges more than 6 hours late', async () => {
  const at = nowSeconds() - 6 * 3600 - 10;
  const label = '0123456789abcdef01234567';
  const sig = sign(keys(TOKEN).secret, { push: FCM, at, label });
  const res = await post({ action: 'send', push: FCM, at, label, sig });
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { sent: false });
  assert.equal(calls.length, 0);
});

test('send returns 200 on 410 and 502 on 500 or network error', async () => {
  const at = nowSeconds();
  const label = '0123456789abcdef01234567';
  const sig = sign(keys(TOKEN).secret, { push: FCM, at, label });

  fetchImpl = async () => ({ ok: false, status: 410 });
  const gone = await post({ action: 'send', push: FCM, at, label, sig });
  assert.equal(gone.code, 200);
  assert.deepEqual(gone.body, { sent: false });

  fetchImpl = async () => ({ ok: false, status: 500 });
  const down = await post({ action: 'send', push: FCM, at, label, sig });
  assert.equal(down.code, 502);
  assert.equal(errors.length, 1);

  fetchImpl = async () => { throw new TypeError(`fetch failed ${TOKEN}`); };
  const net = await post({ action: 'send', push: FCM, at, label, sig });
  assert.equal(net.code, 502);
  assert.equal(errors.length, 2);
});

test('cancel ignores invalid labels and never calls QStash without a valid label', async () => {
  assert.equal(await cancel([]), 0);
  assert.equal(await cancel(undefined), 0);
  assert.equal(await cancel(['short', 'A'.repeat(24), 'g'.repeat(24), 123, null]), 0);
  assert.equal(calls.length, 0);

  const label1 = 'a'.repeat(24);
  const label2 = 'b'.repeat(24);
  assert.equal(await cancel([label1, 'invalid', label1, label2]), 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://qstash.upstash.io/v2/messages?label=${label1}&label=${label2}&async=true`);
  assert.equal(calls[0].options.method, 'DELETE');
  assert.equal(calls[0].options.headers.Authorization, `Bearer ${TOKEN}`);
});

test('plan cancels created QStash messages and refunds limits when scheduling fails', async () => {
  const visitor = 'visitor-rollback-1';
  const now = nowSeconds();
  process.env.DAILY_NUDGES = '6';
  let publishes = 0;
  fetchImpl = async (url, options) => {
    if (options.method === 'POST') {
      publishes += 1;
      return publishes === 1 ? { ok: true, status: 200 } : { ok: false, status: 500 };
    }
    return { ok: true, status: 200 };
  };
  const res = await post({ action: 'plan', visitor, push: FCM, times: [now + 120, now + 240] });
  assert.equal(res.code, 502);
  assert.equal(res.body.error, 'The nudge couldn’t be set. Please try again.');
  assert.equal(calls.length, 3);
  const firstLabel = calls[0].options.headers['Upstash-Label'];
  assert.equal(calls[2].options.method, 'DELETE');
  assert.equal(calls[2].url, `https://qstash.upstash.io/v2/messages?label=${firstLabel}&async=true`);
  assert.equal(planNudges(visitor, 6), null);
});

test('limits cap each visitor at 6 and total at DAILY_NUDGES without going below zero', () => {
  const v1 = 'visitor-limit-0001';
  const v2 = 'visitor-limit-0002';
  usedVisitors.add(v1);
  usedVisitors.add(v2);
  process.env.DAILY_NUDGES = '8';

  assert.equal(planNudges(v1, 6), null);
  assert.deepEqual(planNudges(v1, 1), { code: 429, error: 'That’s all the nudges for today.' });
  assert.deepEqual(planNudges(v2, 3), { code: 429, error: 'That’s all the nudges for today.' });
  assert.equal(planNudges(v2, 2), null);
  dropNudges(v1, 2);
  assert.deepEqual(planNudges(v1, 2), { code: 429, error: 'That’s all the nudges for today.' });
  dropNudges(v1, 2, true);
  assert.equal(planNudges(v1, 2), null);
  dropNudges(v1, 50, true);
  assert.equal(planNudges(v1, 6), null);
});

test('cancelling with made-up labels cannot keep the day’s total from filling', async () => {
  const visitor = 'visitor-fake-cancel';
  const at = nowSeconds() + 3600;
  const fakeLabels = Array.from({ length: 20 }, (_, i) => i.toString(16).padStart(24, '0'));
  process.env.DAILY_NUDGES = '2';

  const first = await post({ action: 'plan', visitor, push: FCM, times: [at] });
  assert.equal(first.code, 200);
  const second = await post({ action: 'plan', visitor, push: FCM, times: [at + 60], cancel: fakeLabels });
  assert.equal(second.code, 200);
  const third = await post({ action: 'plan', visitor, push: FCM, times: [at + 120], cancel: fakeLabels });
  assert.equal(third.code, 429);
  assert.equal(third.body.error, 'That’s all the nudges for today.');
});

test('missing token or NUDGES_OFF returns 503 and never calls fetch', async () => {
  delete process.env.QSTASH_TOKEN;
  for (const body of [{ action: 'key' }, { action: 'plan' }, { action: 'send' }]) {
    const res = await post(body);
    assert.equal(res.code, 503);
    assert.equal(res.body.error, 'Nudges are switched off just now.');
  }
  process.env.QSTASH_TOKEN = TOKEN;
  process.env.NUDGES_OFF = '1';
  const off = await post({ action: 'key' });
  assert.equal(off.code, 503);
  assert.equal(calls.length, 0);
});

test('QSTASH_URL and VERCEL_PROJECT_PRODUCTION_URL are validated and applied', async () => {
  const at = nowSeconds() + 3600;
  process.env.QSTASH_URL = 'https://qstash-eu-central-1.upstash.io/';
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'my-chaser.vercel.app';
  await post({ action: 'plan', visitor: 'visitor-url-000001', push: FCM, times: [at] });
  assert.equal(calls[0].url, 'https://qstash-eu-central-1.upstash.io/v2/publish/https://my-chaser.vercel.app/api/nudge');

  calls = [];
  process.env.QSTASH_URL = 'http://qstash.upstash.io';
  await post({ action: 'plan', visitor: 'visitor-url-000002', push: FCM, times: [at] });
  assert.equal(calls[0].url, 'https://qstash.upstash.io/v2/publish/https://my-chaser.vercel.app/api/nudge');

  calls = [];
  process.env.QSTASH_URL = 'https://qstash.upstash.io.evil.example';
  await post({ action: 'plan', visitor: 'visitor-url-000003', push: FCM, times: [at] });
  assert.equal(calls[0].url, 'https://qstash.upstash.io/v2/publish/https://my-chaser.vercel.app/api/nudge');
});
