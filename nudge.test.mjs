// Tests Web Push nudges against a fake fetch so no network call is made and no secret is used.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import nudge from './api/nudge.js';
import { cancel, keys, pushHost, sendPush, sign, verify } from './lib/push.js';
import { dropNudges, planNudges } from './lib/limits.js';
import { settle } from './public/nudges.mjs';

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
  assert.deepEqual(errors, [
    'Nudges are off: QSTASH_TOKEN is not set.',
    'Nudges are off: QSTASH_TOKEN is not set.',
    'Nudges are off: QSTASH_TOKEN is not set.',
  ]);
  process.env.QSTASH_TOKEN = TOKEN;
  process.env.NUDGES_OFF = '1';
  const off = await post({ action: 'key' });
  assert.equal(off.code, 503);
  assert.equal(errors.length, 3);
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

test('QStash fallback tries next region on 401 and remembers it for booking and cancel', async () => {
  const token = 'qstash-fallback-remember-token';
  process.env.QSTASH_TOKEN = token;
  const at = nowSeconds() + 3600;
  fetchImpl = async (url) => (
    url.startsWith('https://qstash.upstash.io/')
      ? { ok: false, status: 401, json: async () => ({ error: 'wrong region' }) }
      : { ok: true, status: 200, json: async () => ({}) }
  );

  const first = await post({ action: 'plan', visitor: 'visitor-fallback-1', push: FCM, times: [at] });
  assert.equal(first.code, 200);
  assert.equal(first.body.planned.length, 1);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].url.startsWith('https://qstash.upstash.io/v2/publish/'));
  assert.ok(calls[1].url.startsWith('https://qstash-us-east-1.upstash.io/v2/publish/'));
  assert.equal(calls[0].options.headers['Upstash-Label'], calls[1].options.headers['Upstash-Label']);
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[1].options.redirect, 'error');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
  assert.equal(calls[1].options.signal, calls[0].options.signal);
  assert.equal(errors.length, 0);

  calls = [];
  const second = await post({ action: 'plan', visitor: 'visitor-fallback-2', push: FCM, times: [at + 60] });
  assert.equal(second.code, 200);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith('https://qstash-us-east-1.upstash.io/v2/publish/'));

  calls = [];
  const dropped = await cancel([first.body.planned[0].label]);
  assert.equal(dropped, 1);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith('https://qstash-us-east-1.upstash.io/v2/messages?'));
  assert.equal(calls[0].options.method, 'DELETE');
  assert.equal(calls[0].options.redirect, 'error');
});

test('QStash 500 and timeout stop immediately without trying another address', async () => {
  const token500 = 'qstash-stop-500-token';
  process.env.QSTASH_TOKEN = token500;
  const at = nowSeconds() + 3600;
  fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({ error: 'server broke' }) });

  const down = await post({ action: 'plan', visitor: 'visitor-stop-500-1', push: FCM, times: [at] });
  assert.equal(down.code, 502);
  assert.equal(down.body.error, 'The nudge couldn’t be set. Please try again.');
  assert.equal(calls.length, 1);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('status 500'));
  assert.ok(errors[0].includes('qstash:500'));
  assert.ok(errors[0].includes('server broke'));
  assert.ok(!errors[0].includes(token500));

  calls = [];
  errors = [];
  const tokenTimeout = 'qstash-stop-timeout-token';
  process.env.QSTASH_TOKEN = tokenTimeout;
  fetchImpl = async () => { throw new DOMException('timed out', 'TimeoutError'); };

  const timed = await post({ action: 'plan', visitor: 'visitor-stop-timeout', push: FCM, times: [at] });
  assert.equal(timed.code, 502);
  assert.equal(timed.body.error, 'The nudge couldn’t be set. Please try again.');
  assert.equal(calls.length, 1);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('TimeoutError'));
  assert.ok(!errors[0].includes(tokenTimeout));
});

test('QStash all 401 gives one error and never logs token, push address or label', async () => {
  const token = 'qstash-all-401-secret-token';
  process.env.QSTASH_TOKEN = token;
  const at = nowSeconds() + 3600;
  fetchImpl = async (_url, options) => ({
    ok: false,
    status: 401,
    json: async () => ({
      error: `Bad token ${token}\npush ${FCM} label ${options.headers['Upstash-Label']} mail user@example.com!`,
    }),
  });

  const res = await post({ action: 'plan', visitor: 'visitor-all-401-01', push: FCM, times: [at] });
  assert.equal(res.code, 502);
  assert.equal(res.body.error, 'The nudge couldn’t be set. Please try again.');
  assert.equal(calls.length, 3);
  assert.deepEqual(
    calls.map((c) => new URL(c.url).hostname),
    ['qstash.upstash.io', 'qstash-us-east-1.upstash.io', 'qstash-eu-central-1.upstash.io'],
  );
  assert.equal(errors.length, 1);
  const label = calls[0].options.headers['Upstash-Label'];
  const line = errors[0];
  assert.ok(line.includes('status 401'));
  assert.ok(line.includes('qstash:401, qstash-us-east-1:401, qstash-eu-central-1:401'));
  assert.ok(line.includes('Bad token'));
  assert.ok(!line.includes('\n') && !line.includes('\r'));
  assert.ok(!line.includes(token));
  assert.ok(!line.includes(FCM));
  assert.ok(!line.includes(label));
  assert.ok(!line.toLowerCase().includes('http'));
  assert.ok(!line.includes('@'));

  errors = [];
  process.env.QSTASH_TOKEN = 'qstash-long-reason-token';
  fetchImpl = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: `${'word! '.repeat(30)}${'a'.repeat(16)}` }),
  });
  await post({ action: 'plan', visitor: 'visitor-all-401-02', push: FCM, times: [at + 60] });
  const match = errors[0].match(/; ([^;]+)\)\.$/);
  assert.ok(match);
  assert.ok(match[1].length <= 120);
  assert.match(match[1], /^[A-Za-z0-9 .,:'-]+$/);
  assert.ok(!match[1].includes('a'.repeat(16)));
});

test('bad QSTASH_URL values are never used', async () => {
  const at = nowSeconds() + 3600;
  const badUrls = [
    'http://qstash.upstash.io',
    'https://other.example',
    'https://qstash.upstash.io.evil.example',
    'https://user:pass@qstash.upstash.io',
    'https://user@qstash.upstash.io',
    'https://.upstash.io',
  ];
  for (const [index, bad] of badUrls.entries()) {
    calls = [];
    errors = [];
    const token = `qstash-bad-url-token-${index}`;
    process.env.QSTASH_TOKEN = token;
    process.env.QSTASH_URL = bad;
    fetchImpl = async () => ({ ok: false, status: 401 });
    await post({ action: 'plan', visitor: `visitor-bad-url-${index}`, push: FCM, times: [at] });
    assert.deepEqual(
      calls.map((c) => new URL(c.url).origin),
      ['https://qstash.upstash.io', 'https://qstash-us-east-1.upstash.io', 'https://qstash-eu-central-1.upstash.io'],
      bad,
    );
    assert.ok(calls.every((c) => c.options.redirect === 'error'), bad);
    assert.ok(!errors[0].includes(token), bad);
  }
});

test('settle cancels gone entries unless wanted again, and drops past ones', () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const min = 60 * 1000;
  const lGone = '1'.repeat(24);
  const lGoneLater = '2'.repeat(24);
  const lRevived = '3'.repeat(24);
  const lDupGone = '4'.repeat(24);
  const lPastGone = '5'.repeat(24);
  const lNowGone = '6'.repeat(24);
  const lFinished = '7'.repeat(24);
  const lKeepLater = '8'.repeat(24);

  const tasks = [
    { id: 'open', done: false },
    { id: 'done', done: true },
  ];
  const wanted = [
    { at: now + 30 * min, id: 'open', kind: 'morning' },
  ];
  const list = [
    { at: now + 10 * min, id: 'done', kind: 'eve', label: lGone, words: 'old', gone: true },
    { at: now + 20 * min, id: 'open', kind: 'later', label: lGoneLater, words: 'snoozed', gone: true },
    { at: now + 30 * min, id: 'open', kind: 'eve', label: lRevived, words: 'revived', gone: true },
    { at: now + 30 * min, id: 'open', kind: 'eve', label: lDupGone, words: 'dup', gone: true },
    { at: now - 10 * min, id: 'open', kind: 'eve', label: lPastGone, words: 'past', gone: true },
    { at: now, id: 'open', kind: 'eve', label: lNowGone, words: 'now', gone: true },
    { at: now + 40 * min, id: 'done', kind: 'eve', label: lFinished, words: 'fin' },
    { at: now + 50 * min, id: 'open', kind: 'later', label: lKeepLater, words: 'later' },
  ];

  const res = settle({ list, wanted, tasks, now });
  assert.deepEqual(res.cancel, [lGone, lGoneLater, lDupGone, lFinished]);
  assert.deepEqual(res.add, []);
  assert.equal(res.keep.length, 2);
  assert.deepEqual(res.keep[0], { at: now + 30 * min, id: 'open', kind: 'morning', label: lRevived, words: 'revived' });
  assert.equal('gone' in res.keep[0], false);
  assert.deepEqual(res.keep[1], { at: now + 50 * min, id: 'open', kind: 'later', label: lKeepLater, words: 'later' });
});

function makeFakeWorker(source, initialRecord) {
  let record = initialRecord;
  const listeners = {};
  const shownNotices = [];
  const fakeIndexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get() {
                    const getReq = {};
                    queueMicrotask(() => {
                      getReq.result = record;
                      getReq.onsuccess?.();
                      queueMicrotask(() => tx.oncomplete?.());
                    });
                    return getReq;
                  },
                  put(val) {
                    record = val;
                    return {};
                  },
                };
              },
              abort() {},
            };
            return tx;
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  const self = {
    indexedDB: fakeIndexedDB,
    registration: {
      async showNotification(title, options) {
        shownNotices.push({ title, options });
      },
    },
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
  };
  runInNewContext(source, { self });
  return {
    getRecord: () => record,
    shownNotices,
    async triggerPush() {
      const waits = [];
      listeners.push({ waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    },
  };
}

test('service worker ignores entries marked gone and shows nothing when none remain', async () => {
  const swSource = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
  const now = Date.now();

  const onlyGone = makeFakeWorker(swSource, {
    title: 'Chaser',
    nothing: 'Nothing right now',
    open: 'Open',
    later: 'Later',
    list: [{ at: now - 1000, id: 'done', words: 'Finished task', gone: true }],
    shown: [],
  });
  await onlyGone.triggerPush();
  assert.equal(onlyGone.shownNotices.length, 1);
  assert.equal(onlyGone.shownNotices[0].title, 'Chaser');
  assert.equal(onlyGone.shownNotices[0].options.body, 'Nothing right now');
  assert.equal(onlyGone.shownNotices[0].options.tag, 'chaser-nothing');
  assert.deepEqual(onlyGone.getRecord().shown, []);

  const liveAt = now - 5000;
  const mixed = makeFakeWorker(swSource, {
    title: 'Chaser',
    nothing: 'Nothing right now',
    open: 'Open',
    later: 'Later',
    list: [
      { at: liveAt, id: 'live', words: 'Live reminder' },
      { at: now - 1000, id: 'gone', words: 'Finished task', gone: true },
    ],
    shown: [],
  });
  await mixed.triggerPush();
  assert.equal(mixed.shownNotices.length, 1);
  assert.equal(mixed.shownNotices[0].options.body, 'Live reminder');
  assert.equal(mixed.shownNotices[0].options.tag, 'chaser-live');
  assert.deepEqual([...mixed.getRecord().shown], [liveAt]);
});

test('a key or address pasted with quotes and spaces still works', async () => {
  process.env.QSTASH_TOKEN = ' "quoted-token-for-tests" ';
  process.env.QSTASH_URL = '"https://qstash-us-east-1.upstash.io/" ';
  const real = globalThis.fetch, seen = [];
  globalThis.fetch = async (url, init) => { seen.push([String(url), init.headers.Authorization]); return Response.json({ messageId: 'm' }); };
  try {
    const { schedule } = await import('./lib/push.js');
    await schedule({ push: 'https://fcm.googleapis.com/fcm/send/x', at: Math.floor(Date.now() / 1000) + 3600, label: 'a'.repeat(24) });
  } finally { globalThis.fetch = real; delete process.env.QSTASH_TOKEN; delete process.env.QSTASH_URL; }
  assert.ok(seen[0][0].startsWith('https://qstash-us-east-1.upstash.io/v2/publish/https://'));
  assert.equal(seen[0][1], 'Bearer quoted-token-for-tests');
});
