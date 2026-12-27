// Tests public/when.mjs rules and public/sw.js lifecycle, push, notificationclick and fetch via node:vm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { nudgeTimes, quietUntil } from './public/when.mjs';
import { settle } from './public/nudges.mjs';

const SW_SOURCE = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ORIGIN = 'https://chaser.example';
const RealDate = Date;

const local = (y, m, d, h = 0, min = 0, sec = 0, ms = 0) => new RealDate(y, m - 1, d, h, min, sec, ms).getTime();

function makeFakeDate(fixedMs) {
  return class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(fixedMs);
      else super(...args);
    }
    static now() { return fixedMs; }
  };
}

function makeFakeIndexedDB({ initial, raw = false, failOpen = false, failGet = false } = {}) {
  const databases = new Map();
  const txLog = [];

  function ensureDb(name) {
    if (!databases.has(name)) databases.set(name, { version: 0, stores: new Map() });
    return databases.get(name);
  }

  function seed(name, storeName, key, value) {
    const state = ensureDb(name);
    if (state.version < 1) state.version = 1;
    if (!state.stores.has(storeName)) state.stores.set(storeName, new Map());
    state.stores.get(storeName).set(key, structuredClone(value));
  }

  function peek(name, storeName, key) {
    const value = databases.get(name)?.stores.get(storeName)?.get(key);
    return structuredClone(value);
  }

  if (raw) seed('chaser', 'kv', 'nudges', initial);
  else if (initial !== undefined) seed('chaser', 'kv', 'nudges', initial);

  const indexedDB = {
    open(name, version = 1) {
      const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => {
        if (failOpen) {
          req.error = new Error('open failed');
          req.onerror?.({ target: req });
          return;
        }
        const state = ensureDb(name);
        const db = {
          objectStoreNames: { contains: (storeName) => state.stores.has(storeName) },
          createObjectStore(storeName) {
            if (!state.stores.has(storeName)) state.stores.set(storeName, new Map());
          },
          close() {},
          transaction(storeName, mode = 'readonly') {
            const log = { storeName, mode, ops: [] };
            txLog.push(log);
            let pending = 0;
            let aborted = false;
            let finished = false;
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              abort() {
                if (aborted || finished) return;
                aborted = true;
                tx.onabort?.({ target: tx });
              },
              objectStore(targetName) {
                const map = state.stores.get(targetName);
                if (!map) throw new Error(`missing object store ${targetName}`);
                const maybeFinish = () => {
                  if (!finished && !aborted && pending === 0) {
                    finished = true;
                    tx.oncomplete?.({ target: tx });
                  }
                };
                return {
                  get(key) {
                    pending += 1;
                    const getReq = { result: undefined, error: null, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      if (aborted) return;
                      log.ops.push('get');
                      if (failGet) {
                        getReq.error = new Error('get failed');
                        aborted = true;
                        getReq.onerror?.({ target: getReq });
                        tx.error = getReq.error;
                        tx.onerror?.({ target: tx });
                        return;
                      }
                      getReq.result = structuredClone(map.get(key));
                      getReq.onsuccess?.({ target: getReq });
                      pending -= 1;
                      queueMicrotask(maybeFinish);
                    });
                    return getReq;
                  },
                  put(value, key) {
                    pending += 1;
                    const putReq = { result: undefined, error: null, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      if (aborted) return;
                      log.ops.push('put');
                      map.set(key, structuredClone(value));
                      putReq.result = key;
                      putReq.onsuccess?.({ target: putReq });
                      pending -= 1;
                      queueMicrotask(maybeFinish);
                    });
                    return putReq;
                  },
                };
              },
            };
            return tx;
          },
        };
        req.result = db;
        if (version > state.version) {
          req.onupgradeneeded?.({ target: req });
          state.version = version;
        }
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };

  return { indexedDB, txLog, peek: (key = 'nudges') => peek('chaser', 'kv', key) };
}

function makeFakeCaches(seed = {}) {
  const store = new Map();
  for (const [name, entries] of Object.entries(seed)) {
    const map = new Map();
    for (const [key, res] of Object.entries(entries)) map.set(key, res);
    store.set(name, map);
  }
  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new Map());
      const map = store.get(name);
      return {
        async put(key, res) { map.set(typeof key === 'string' ? key : key.url, res); },
        async match(key) { return map.get(typeof key === 'string' ? key : key.url); },
      };
    },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
  };
  return { caches, store };
}

function loadSw({
  nowMs = local(2026, 6, 15, 14, 0),
  dbRecord,
  rawDb = false,
  failOpen = false,
  failGet = false,
  cacheSeed = {},
  fetchImpl,
  windows = [],
} = {}) {
  const listeners = new Map();
  const notifications = [];
  const fetchCalls = [];
  const openedWindows = [];
  const idb = makeFakeIndexedDB({ initial: dbRecord, raw: rawDb, failOpen, failGet });
  const cacheApi = makeFakeCaches(cacheSeed);
  let skipWaitingCalled = false;
  let claimCalled = false;

  const sandbox = {
    URL,
    Response,
    Request,
    Date: makeFakeDate(nowMs),
    indexedDB: idb.indexedDB,
    caches: cacheApi.caches,
    location: new URL(`${ORIGIN}/sw.js`),
    registration: {
      async showNotification(title, options) {
        notifications.push(structuredClone({ title, options }));
      },
    },
    clients: {
      async matchAll() { return windows; },
      async openWindow(url) { openedWindows.push(url); },
      async claim() { claimCalled = true; },
    },
    async skipWaiting() { skipWaitingCalled = true; },
    async fetch(input, init) {
      fetchCalls.push({ input, init });
      if (fetchImpl) return fetchImpl(input, init);
      throw new TypeError('network down');
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
  };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SW_SOURCE, sandbox, { filename: 'public/sw.js' });

  async function dispatch(type, extra = {}) {
    const handler = listeners.get(type);
    assert.ok(handler, `missing listener for ${type}`);
    const waited = [];
    let responded = null;
    const event = {
      ...extra,
      waitUntil(promise) { waited.push(promise); },
      respondWith(promise) { responded = promise; },
    };
    handler(event);
    await Promise.all(waited);
    const response = responded ? await responded : undefined;
    return { responded: responded !== null, response };
  }

  return {
    dispatch,
    notifications,
    fetchCalls,
    openedWindows,
    txLog: idb.txLog,
    peek: idb.peek,
    caches: cacheApi.store,
    get skipWaitingCalled() { return skipWaitingCalled; },
    get claimCalled() { return claimCalled; },
  };
}

/* ---------- when.mjs ---------- */

test('quietUntil enforces 21:00 to 08:00 boundaries in local time', () => {
  const t2059 = local(2026, 6, 15, 20, 59);
  const t2100 = local(2026, 6, 15, 21, 0);
  const t2330 = local(2026, 6, 15, 23, 30);
  const t0000 = local(2026, 6, 16, 0, 0);
  const t0759 = local(2026, 6, 16, 7, 59);
  const t0800 = local(2026, 6, 16, 8, 0);
  const nextMorning = local(2026, 6, 16, 8, 0);

  assert.equal(quietUntil(t2059), t2059);
  assert.equal(quietUntil(t2100), nextMorning);
  assert.equal(quietUntil(t2330), nextMorning);
  assert.equal(quietUntil(t0000), nextMorning);
  assert.equal(quietUntil(t0759), nextMorning);
  assert.equal(quietUntil(t0800), t0800);

  // Month boundary rollover
  assert.equal(quietUntil(local(2026, 1, 31, 21, 0)), local(2026, 2, 1, 8, 0));
});

test('nudgeTimes builds eve and morning across month boundaries and skips done or dateless tasks', () => {
  const now = local(2026, 2, 27, 10, 0);
  const tasks = [
    { id: 'rent', done: false, deadline: '2026-03-01' },
    { id: 'paid', done: true, deadline: '2026-03-01' },
    { id: 'someday', done: false },
  ];
  assert.deepEqual(nudgeTimes({ tasks, now }), [
    { at: local(2026, 2, 28, 19, 0), id: 'rent', kind: 'eve' },
    { at: local(2026, 3, 1, 9, 0), id: 'rent', kind: 'morning' },
  ]);
});

test('nudgeTimes caps at two per local day by again, nearest deadline, then earlier time, with one per minute', () => {
  const now = local(2026, 6, 10, 10, 0);
  const tasks = [
    { id: 'far', done: false, deadline: '2026-06-13' },       // eve Jun 12 19:00
    { id: 'near', done: false, deadline: '2026-06-12' },      // morning Jun 12 09:00
    { id: 'same', done: false, deadline: '2026-06-12' },      // morning Jun 12 09:00 (same minute as near)
    { id: 'again', done: false, deadline: '2026-06-20', remindOn: '2026-06-12' }, // again Jun 12 09:00 beats morning
  ];
  const result = nudgeTimes({ tasks, now });
  const jun12 = result.filter((item) => item.at >= local(2026, 6, 12, 0) && item.at < local(2026, 6, 13, 0));
  assert.deepEqual(jun12, [
    { at: local(2026, 6, 12, 9, 0), id: 'again', kind: 'again' },
    { at: local(2026, 6, 12, 19, 0), id: 'far', kind: 'eve' },
  ]);

  // Three distinct times on the same day: 'again' and nearest deadline win over later deadline.
  const crowded = [
    { id: 't-late', done: false, deadline: '2026-06-16' },    // eve Jun 15 19:00
    { id: 't-mid', done: false, deadline: '2026-06-15' },     // morning Jun 15 09:00
    { id: 't-ring', done: false },                            // ring Jun 15 14:00 (no deadline, still 'again')
  ];
  const ring = { id: 't-ring', at: local(2026, 6, 15, 14, 0) };
  const picked = nudgeTimes({ tasks: crowded, ring, now: local(2026, 6, 14, 12, 0) })
    .filter((item) => item.at >= local(2026, 6, 15, 0) && item.at < local(2026, 6, 16, 0));
  assert.deepEqual(picked, [
    { at: local(2026, 6, 15, 9, 0), id: 't-mid', kind: 'morning' },
    { at: local(2026, 6, 15, 14, 0), id: 't-ring', kind: 'again' },
  ]);
});

test('nudgeTimes keeps the six soonest and drops times under 2 minutes or over 85 days away', () => {
  const now = local(2026, 6, 1, 10, 0);
  const tasks = [
    { id: 'too-soon', done: false },
    { id: 'd1', done: false, deadline: '2026-06-03' },
    { id: 'd2', done: false, deadline: '2026-06-05' },
    { id: 'd3', done: false, deadline: '2026-06-07' },
    { id: 'd4', done: false, deadline: '2026-06-09' },
    { id: 'over-85', done: false, deadline: '2026-08-27' }, // 87 days away
  ];
  const result = nudgeTimes({ tasks, ring: { id: 'too-soon', at: now + 90 * 1000 }, now });
  assert.equal(result.length, 6);
  assert.deepEqual(result.map((item) => [item.id, item.kind]), [
    ['d1', 'eve'],
    ['d1', 'morning'],
    ['d2', 'eve'],
    ['d2', 'morning'],
    ['d3', 'eve'],
    ['d3', 'morning'],
  ]);

  const farOnly = nudgeTimes({ tasks: [{ id: 'over-85', done: false, deadline: '2026-08-27' }], now });
  assert.deepEqual(farOnly, []);
  const edge85 = nudgeTimes({ tasks: [{ id: 'edge', done: false, remindOn: '2026-08-25' }], now: local(2026, 6, 1, 9, 0) });
  assert.deepEqual(edge85, [{ at: local(2026, 8, 25, 9, 0), id: 'edge', kind: 'again' }]);
});

test('nudgeTimes handles remindOn, ring quiet hours, minute rounding and done ring tasks', () => {
  const now = local(2026, 6, 15, 10, 0);
  const tasks = [
    { id: 'a', done: false, remindOn: '2026-06-15' }, // today: ignored
    { id: 'b', done: false, remindOn: '2026-06-14' }, // past: ignored
    { id: 'c', done: false, remindOn: '2026-06-17' }, // future: kept
    { id: 'd', done: true, remindOn: '2026-06-18' },  // done: ignored
  ];
  assert.deepEqual(nudgeTimes({ tasks, ring: { id: 'd', at: now + HOUR }, now }), [
    { at: local(2026, 6, 17, 9, 0), id: 'c', kind: 'again' },
  ]);

  const withQuietRing = nudgeTimes({
    tasks: [{ id: 'r', done: false }],
    ring: { id: 'r', at: local(2026, 6, 15, 22, 15, 45) },
    now,
  });
  assert.deepEqual(withQuietRing, [{ at: local(2026, 6, 16, 8, 0), id: 'r', kind: 'again' }]);

  const rounded = nudgeTimes({
    tasks: [{ id: 'r', done: false }],
    ring: { id: 'r', at: local(2026, 6, 15, 12, 34, 55) },
    now,
  });
  assert.deepEqual(rounded, [{ at: local(2026, 6, 15, 12, 34, 0), id: 'r', kind: 'again' }]);
});

/* ---------- sw.js ---------- */

test('push shows the latest due nudge, marks all due entries shown in one readwrite transaction, and caps shown at 30', async () => {
  const now = local(2026, 6, 15, 14, 0);
  const oldShown = Array.from({ length: 29 }, (_, i) => now - (40 + i) * HOUR);
  const earlierAt = now - 30 * MINUTE;
  const latestAt = now - 5 * MINUTE;
  const sw = loadSw({
    nowMs: now,
    dbRecord: {
      title: 'Chaser',
      nothing: 'All calm',
      open: 'Open it',
      later: 'Later',
      visitor: 'visitor-id-12345678',
      push: 'https://fcm.googleapis.com/fcm/send/test',
      shown: oldShown,
      list: [
        { at: earlierAt, id: 't1', words: 'Call the bank' },
        { at: latestAt, id: 't2', words: 'Pay power bill' },
        { at: now - 7 * HOUR, id: 'stale', words: 'Too old' },
        { at: now + 5 * MINUTE, id: 'future', words: 'Not yet' },
      ],
    },
  });

  await sw.dispatch('push');
  assert.equal(sw.notifications.length, 1);
  assert.deepEqual(sw.notifications[0], {
    title: 'Chaser',
    options: {
      body: 'Pay power bill',
      tag: 'chaser-t2',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { id: 't2', words: 'Pay power bill' },
      actions: [
        { action: 'open', title: 'Open it' },
        { action: 'later', title: 'Later' },
      ],
    },
  });

  const saved = sw.peek();
  assert.equal(saved.shown.length, 30);
  assert.equal(saved.shown.includes(earlierAt), true);
  assert.equal(saved.shown.includes(latestAt), true);
  assert.equal(saved.shown.includes(oldShown[0]), false);
  assert.equal(sw.txLog.length, 1);
  assert.equal(sw.txLog[0].mode, 'readwrite');
  assert.deepEqual(sw.txLog[0].ops, ['get', 'put']);
});

test('push still shows a notification with no later action when nothing is due', async () => {
  const now = local(2026, 6, 15, 14, 0);
  const sw = loadSw({
    nowMs: now,
    dbRecord: {
      title: 'Chaser',
      nothing: 'Nothing waiting',
      open: 'Open',
      later: 'Later',
      list: [{ at: now - 10 * MINUTE, id: 't1', words: 'Already seen' }],
      shown: [now - 10 * MINUTE],
    },
  });

  await sw.dispatch('push');
  assert.equal(sw.notifications.length, 1);
  assert.equal(sw.notifications[0].options.body, 'Nothing waiting');
  assert.equal(sw.notifications[0].options.tag, 'chaser-nothing');
  assert.equal(sw.notifications[0].options.actions, undefined);
});

test('push still shows a notification when stored data is broken or IndexedDB fails', async () => {
  const broken = loadSw({ dbRecord: 'corrupted-data', rawDb: true });
  await broken.dispatch('push');
  assert.equal(broken.notifications.length, 1);
  assert.equal(broken.notifications[0].title, 'Chaser');
  assert.equal(broken.notifications[0].options.tag, 'chaser-nothing');
  assert.equal(broken.notifications[0].options.actions, undefined);

  const failed = loadSw({ failOpen: true });
  await failed.dispatch('push');
  assert.equal(failed.notifications.length, 1);
  assert.equal(failed.notifications[0].title, 'Chaser');
  assert.equal(failed.notifications[0].options.tag, 'chaser-nothing');
});

test('later plans one hour ahead rounded up to a whole minute and saves the entry', async () => {
  const now = local(2026, 6, 15, 14, 15, 10);
  const expectedAtSec = Math.floor(local(2026, 6, 15, 15, 16, 0) / 1000);
  const label = '0123456789abcdef01234567';
  const sw = loadSw({
    nowMs: now,
    dbRecord: {
      title: 'Chaser',
      open: 'Open',
      later: 'Later',
      visitor: 'visitor-id-12345678',
      push: 'https://fcm.googleapis.com/fcm/send/test',
      list: [],
      shown: [],
    },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() { return { planned: [{ at: expectedAtSec, label }] }; },
    }),
  });

  let closed = false;
  await sw.dispatch('notificationclick', {
    action: 'later',
    notification: {
      title: 'Chaser',
      body: 'Pay power bill',
      tag: 'chaser-t2',
      data: { id: 't2', words: 'Pay power bill' },
      close() { closed = true; },
    },
  });

  assert.equal(closed, true);
  assert.equal(sw.fetchCalls.length, 1);
  assert.equal(sw.fetchCalls[0].input, '/api/nudge');
  assert.deepEqual(JSON.parse(sw.fetchCalls[0].init.body), {
    action: 'plan',
    visitor: 'visitor-id-12345678',
    push: 'https://fcm.googleapis.com/fcm/send/test',
    times: [expectedAtSec],
  });
  assert.deepEqual(sw.peek().list, [
    { at: expectedAtSec * 1000, id: 't2', words: 'Pay power bill', label },
  ]);
  assert.equal(sw.notifications.length, 0);
  const writeTx = sw.txLog.find((tx) => tx.mode === 'readwrite');
  assert.deepEqual(writeTx.ops, ['get', 'put']);
});

test('later at 20:30 moves to 08:00 the next morning', async () => {
  const now = local(2026, 6, 15, 20, 30, 0);
  const expectedAtSec = Math.floor(local(2026, 6, 16, 8, 0, 0) / 1000);
  const label = 'abcdef0123456789abcdef01';
  const sw = loadSw({
    nowMs: now,
    dbRecord: {
      title: 'Chaser',
      open: 'Open',
      later: 'Later',
      visitor: 'visitor-id-12345678',
      push: 'https://fcm.googleapis.com/fcm/send/test',
      list: [],
      shown: [],
    },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() { return { planned: [{ at: expectedAtSec, label }] }; },
    }),
  });

  await sw.dispatch('notificationclick', {
    action: 'later',
    notification: {
      title: 'Chaser',
      body: 'Call Amma',
      tag: 'chaser-amma',
      data: { id: 'amma', words: 'Call Amma' },
      close() {},
    },
  });

  assert.deepEqual(JSON.parse(sw.fetchCalls[0].init.body).times, [expectedAtSec]);
  assert.equal(sw.peek().list[0].at, local(2026, 6, 16, 8, 0, 0));
});

test('failed later shows the same notification again so nothing is lost', async () => {
  const now = local(2026, 6, 15, 14, 0);
  const sw = loadSw({
    nowMs: now,
    dbRecord: {
      title: 'Chaser',
      open: 'Open',
      later: 'Later',
      visitor: 'visitor-id-12345678',
      push: 'https://fcm.googleapis.com/fcm/send/test',
      list: [],
      shown: [],
    },
    fetchImpl: async () => ({ ok: false, status: 502 }),
  });

  await sw.dispatch('notificationclick', {
    action: 'later',
    notification: {
      title: 'Chaser',
      body: 'Renew pass',
      tag: 'chaser-pass',
      data: { id: 'pass', words: 'Renew pass' },
      close() {},
    },
  });

  assert.equal(sw.peek().list.length, 0);
  assert.equal(sw.notifications.length, 1);
  assert.equal(sw.notifications[0].title, 'Chaser');
  assert.equal(sw.notifications[0].options.body, 'Renew pass');
  assert.equal(sw.notifications[0].options.tag, 'chaser-pass');
  assert.deepEqual(sw.notifications[0].options.data, { id: 'pass', words: 'Renew pass' });
  assert.deepEqual(sw.notifications[0].options.actions, [
    { action: 'open', title: 'Open' },
    { action: 'later', title: 'Later' },
  ]);
});

test('clicking a notification focuses an existing window or opens the right route', async () => {
  const events = [];
  const win = {
    url: `${ORIGIN}/#today`,
    async focus() { events.push('focus'); },
    postMessage(msg) { events.push(structuredClone(msg)); },
  };
  const withWindow = loadSw({ windows: [win] });
  await withWindow.dispatch('notificationclick', {
    action: 'open',
    notification: { data: { id: 'task 1' }, close() {} },
  });
  assert.deepEqual(events, ['focus', { open: 'task 1' }]);
  assert.deepEqual(withWindow.openedWindows, []);

  const withoutWindow = loadSw({ windows: [] });
  await withoutWindow.dispatch('notificationclick', {
    action: '',
    notification: { data: { id: 'a/b c' }, close() {} },
  });
  await withoutWindow.dispatch('notificationclick', {
    action: '',
    notification: { data: {}, close() {} },
  });
  assert.deepEqual(withoutWindow.openedWindows, ['/#task/a%2Fb%20c', '/#today']);
});

test('fetch ignores script requests and serves offline.html only when navigation fails', async () => {
  const offlinePage = new Response('<h1>Offline</h1>', { status: 200 });
  const onlinePage = new Response('<h1>Online</h1>', { status: 200 });
  const sw = loadSw({
    cacheSeed: { 'chaser-offline-1': { '/offline.html': offlinePage } },
    fetchImpl: async (req) => {
      if (req.fail) throw new TypeError('offline');
      return onlinePage;
    },
  });

  const scriptResult = await sw.dispatch('fetch', {
    request: { mode: 'no-cors', url: `${ORIGIN}/app.mjs` },
  });
  assert.equal(scriptResult.responded, false);
  assert.equal(sw.fetchCalls.length, 0);

  const onlineResult = await sw.dispatch('fetch', {
    request: { mode: 'navigate', url: `${ORIGIN}/` },
  });
  assert.equal(onlineResult.responded, true);
  assert.equal(onlineResult.response, onlinePage);

  const offlineResult = await sw.dispatch('fetch', {
    request: { mode: 'navigate', url: `${ORIGIN}/`, fail: true },
  });
  assert.equal(offlineResult.responded, true);
  assert.equal(offlineResult.response, offlinePage);
});

test('install caches offline.html with reload and activate removes old chaser caches', async () => {
  const offlinePage = new Response('offline', { status: 200 });
  const sw = loadSw({
    cacheSeed: {
      'chaser-offline-0': { '/offline.html': new Response('old') },
      'other-cache': { '/keep': new Response('keep') },
    },
    fetchImpl: async () => offlinePage,
  });

  await sw.dispatch('install');
  assert.equal(sw.fetchCalls[0].input, '/offline.html');
  assert.equal(sw.fetchCalls[0].init.cache, 'reload');
  assert.equal(sw.caches.get('chaser-offline-1').get('/offline.html'), offlinePage);
  assert.equal(sw.skipWaitingCalled, true);

  await sw.dispatch('activate');
  assert.equal(sw.caches.has('chaser-offline-0'), false);
  assert.equal(sw.caches.has('chaser-offline-1'), true);
  assert.equal(sw.caches.has('other-cache'), true);
  assert.equal(sw.claimCalled, true);
});

/* ---------- nudges.mjs settle ---------- */

test('settle: an unchanged plan needs no call', () => {
  const now = local(2026, 6, 15, 10, 0);
  const t1 = local(2026, 6, 16, 19, 0);
  const t2 = local(2026, 6, 17, 9, 0);
  const tasks = [{ id: 'a', done: false }];
  const list = [
    { at: t1, id: 'a', kind: 'eve', label: 'aaaa00000000000000000001', words: 'Eve words' },
    { at: t2, id: 'a', kind: 'morning', label: 'aaaa00000000000000000002', words: 'Morning words' },
  ];
  const wanted = [
    { at: t1, id: 'a', kind: 'eve' },
    { at: t2, id: 'a', kind: 'morning' },
  ];
  assert.deepEqual(settle({ list, wanted, tasks, now }), { keep: list, cancel: [], add: [] });
});

test('settle: finishing a task cancels its future label', () => {
  const now = local(2026, 6, 15, 10, 0);
  const t1 = local(2026, 6, 16, 19, 0);
  const tasks = [{ id: 'a', done: true }];
  const list = [
    { at: t1, id: 'a', kind: 'eve', label: 'bbbb00000000000000000001', words: 'Eve words' },
  ];
  assert.deepEqual(settle({ list, wanted: [], tasks, now }), {
    keep: [],
    cancel: ['bbbb00000000000000000001'],
    add: [],
  });
});

test('settle: a changed date cancels one label and adds one time', () => {
  const now = local(2026, 6, 15, 10, 0);
  const oldAt = local(2026, 6, 16, 19, 0);
  const newAt = local(2026, 6, 19, 19, 0);
  const tasks = [{ id: 'a', done: false }];
  const list = [
    { at: oldAt, id: 'a', kind: 'eve', label: 'cccc00000000000000000001', words: 'Old eve' },
  ];
  const wanted = [{ at: newAt, id: 'a', kind: 'eve' }];
  assert.deepEqual(settle({ list, wanted, tasks, now }), {
    keep: [],
    cancel: ['cccc00000000000000000001'],
    add: [{ at: newAt, id: 'a', kind: 'eve' }],
  });
});

test('settle: a later entry survives while its task is open and cancels when done or deleted', () => {
  const now = local(2026, 6, 15, 10, 0);
  const tLater1 = local(2026, 6, 15, 11, 0);
  const tLater2 = local(2026, 6, 15, 12, 0);
  const entryNoKind = { at: tLater1, id: 'open', words: 'Snoozed', label: 'dddd00000000000000000001' };
  const entryLaterKind = { at: tLater2, id: 'open', kind: 'later', words: 'Snoozed 2', label: 'dddd00000000000000000002' };

  assert.deepEqual(settle({
    list: [entryNoKind, entryLaterKind],
    wanted: [],
    tasks: [{ id: 'open', done: false }],
    now,
  }), {
    keep: [entryNoKind, entryLaterKind],
    cancel: [],
    add: [],
  });

  assert.deepEqual(settle({
    list: [entryNoKind, entryLaterKind],
    wanted: [],
    tasks: [{ id: 'open', done: true }],
    now,
  }), {
    keep: [],
    cancel: ['dddd00000000000000000001', 'dddd00000000000000000002'],
    add: [],
  });

  assert.deepEqual(settle({
    list: [entryNoKind, entryLaterKind],
    wanted: [],
    tasks: [],
    now,
  }), {
    keep: [],
    cancel: ['dddd00000000000000000001', 'dddd00000000000000000002'],
    add: [],
  });
});

test('settle: another task taking the same minute reuses the label', () => {
  const now = local(2026, 6, 15, 10, 0);
  const sameAt = local(2026, 6, 16, 9, 0);
  const tasks = [
    { id: 'a', done: false },
    { id: 'b', done: false },
  ];
  const list = [
    { at: sameAt, id: 'a', kind: 'morning', label: 'eeee00000000000000000001', words: 'Task A' },
  ];
  const wanted = [{ at: sameAt, id: 'b', kind: 'again' }];
  assert.deepEqual(settle({ list, wanted, tasks, now }), {
    keep: [{ at: sameAt, id: 'b', kind: 'again', label: 'eeee00000000000000000001', words: 'Task A' }],
    cancel: [],
    add: [],
  });
});

test('settle: a recent past entry stays for an open task, an old one or closed task entry goes', () => {
  const now = local(2026, 6, 15, 14, 0);
  const recentOpen = { at: now - 5 * HOUR, id: 'open', kind: 'morning', label: 'ffff00000000000000000001', words: 'Recent' };
  const exactSixHours = { at: now - 6 * HOUR, id: 'open', kind: 'morning', label: 'ffff00000000000000000002', words: 'Edge' };
  const tooOld = { at: now - 6 * HOUR - 1, id: 'open', kind: 'morning', label: 'ffff00000000000000000003', words: 'Old' };
  const recentDone = { at: now - HOUR, id: 'done', kind: 'morning', label: 'ffff00000000000000000004', words: 'Done' };
  const tasks = [
    { id: 'open', done: false },
    { id: 'done', done: true },
  ];
  assert.deepEqual(settle({
    list: [recentOpen, exactSixHours, tooOld, recentDone],
    wanted: [],
    tasks,
    now,
  }), {
    keep: [recentOpen, exactSixHours],
    cancel: [],
    add: [],
  });
});
