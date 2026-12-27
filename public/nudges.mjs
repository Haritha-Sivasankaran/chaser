// Page side of nudges when Chaser is closed: permission, planning, IndexedDB sync with public/sw.js,
// and silent service worker registration.
import { t } from './i18n.mjs';
import { nudgeTimes } from './when.mjs';

const DB_NAME = 'chaser';
const DB_VERSION = 1;
const STORE = 'kv';
const KEY = 'nudges';
const SIX_HOURS = 6 * 60 * 60 * 1000;
const TEN_MIN = 10 * 60 * 1000;
const NINETY_DAYS = 90 * 86400;
const LABEL = /^[a-f0-9]{24}$/;
const MAX_CANCEL = 20;
const MAX_TITLE = 60;

const isLabel = (value) => typeof value === 'string' && LABEL.test(value);
const asRecord = (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null);

function shortTitle(title) {
  const clean = typeof title === 'string' ? title.trim() : '';
  const chars = Array.from(clean);
  return chars.length > MAX_TITLE ? `${chars.slice(0, MAX_TITLE - 1).join('').trimEnd()}…` : clean;
}

// Words for one notification, through t(). Nine literal keys for 3 kinds x 3 chasers.
export function sentence(kind, chaser, title, hide = false) {
  const task = hide ? t('nudgeSecret') : shortTitle(title);
  const who = chaser === 'amma' || chaser === 'driver' ? chaser : 'friend';
  if (kind === 'eve') {
    if (who === 'amma') return t('nudgeEveAmma', { task });
    if (who === 'driver') return t('nudgeEveDriver', { task });
    return t('nudgeEveFriend', { task });
  }
  if (kind === 'morning') {
    if (who === 'amma') return t('nudgeMorningAmma', { task });
    if (who === 'driver') return t('nudgeMorningDriver', { task });
    return t('nudgeMorningFriend', { task });
  }
  if (who === 'amma') return t('nudgeAgainAmma', { task });
  if (who === 'driver') return t('nudgeAgainDriver', { task });
  return t('nudgeAgainFriend', { task });
}

// Compares what is currently stored in IndexedDB with what nudgeTimes wants now.
// Only the time is scheduled on the server, so a future entry with a label matching a wanted `at` is reused.
export function settle({ list = [], wanted = [], tasks = [], now = Date.now() } = {}) {
  const entries = Array.isArray(list) ? list : [];
  const desired = Array.isArray(wanted) ? wanted : [];
  const taskList = Array.isArray(tasks) ? tasks : [];
  const openIds = new Set(taskList.filter((task) => task && !task.done).map((task) => task.id));
  const wantedByAt = new Map(desired.filter((item) => item && Number.isFinite(item.at)).map((item) => [item.at, item]));
  const matched = new Set();
  const keep = [];
  const cancel = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || !Number.isFinite(entry.at)) continue;

    if (entry.at <= now) {
      if (!entry.gone && entry.at >= now - SIX_HOURS && openIds.has(entry.id)) keep.push({ ...entry });
      continue;
    }

    const match = wantedByAt.get(entry.at);
    if (match && typeof entry.label === 'string' && entry.label && !matched.has(entry.at)) {
      matched.add(entry.at);
      const { gone: _, ...kept } = entry;
      keep.push({ ...kept, id: match.id, kind: match.kind });
      continue;
    }

    if (!entry.gone && (!entry.kind || entry.kind === 'later') && openIds.has(entry.id)) {
      keep.push({ ...entry });
      continue;
    }

    if (typeof entry.label === 'string' && entry.label) cancel.push(entry.label);
  }

  const add = desired.filter((item) => item && Number.isFinite(item.at) && !matched.has(item.at));
  return { keep, cancel: [...new Set(cancel)], add };
}

function base64UrlToBytes(text) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sameBytes(buffer, bytes) {
  if (!buffer || !bytes) return false;
  const view = new Uint8Array(buffer);
  if (view.length !== bytes.length) return false;
  for (let i = 0; i < view.length; i += 1) {
    if (view[i] !== bytes[i]) return false;
  }
  return true;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('db open failed'));
  });
}

function readRecord() {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(asRecord(req.result));
    req.onerror = () => reject(req.error || new Error('db get failed'));
    tx.onabort = () => reject(tx.error || new Error('db tx aborted'));
  }).finally(() => {
    try { db.close(); } catch {}
  }));
}

function updateRecord(mutate) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const getReq = store.get(KEY);
    let result;
    let failed = false;

    getReq.onerror = () => {
      failed = true;
      reject(getReq.error || new Error('db get failed'));
    };
    getReq.onsuccess = () => {
      try {
        const out = mutate(asRecord(getReq.result));
        result = out?.result;
        if (out && Object.prototype.hasOwnProperty.call(out, 'value')) {
          const putReq = store.put(out.value, KEY);
          putReq.onerror = () => {
            failed = true;
            reject(putReq.error || new Error('db put failed'));
          };
        }
      } catch (err) {
        failed = true;
        try { tx.abort(); } catch {}
        reject(err);
      }
    };
    tx.oncomplete = () => { if (!failed) resolve(result); };
    tx.onerror = () => { if (!failed) reject(tx.error || new Error('db tx failed')); };
    tx.onabort = () => { if (!failed) reject(tx.error || new Error('db tx aborted')); };
  }).finally(() => {
    try { db.close(); } catch {}
  }));
}

function deleteRecord() {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).delete(KEY);
    req.onerror = () => reject(req.error || new Error('db delete failed'));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('db tx failed'));
    tx.onabort = () => reject(tx.error || new Error('db tx aborted'));
  }).finally(() => {
    try { db.close(); } catch {}
  }));
}

function isIos() {
  const ua = navigator.userAgent || '';
  return /iP(hone|ad|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function hasPushSupport() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function isIphoneBrowserTab() {
  return isIos() && !hasPushSupport() && navigator.standalone === false;
}

function sameList(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (!left || !right) return false;
    if (left.at !== right.at || left.id !== right.id || left.label !== right.label
      || left.words !== right.words || (left.kind || '') !== (right.kind || '')
      || Boolean(left.gone) !== Boolean(right.gone)) {
      return false;
    }
  }
  return true;
}

// What the page lends: api, state, save, visitor, update.
export function setUpNudges(page) {
  const nudgesOn = () => Boolean(page.state.nudges?.on);
  const nudgesHide = () => Boolean(page.state.nudges?.hide);
  const notify = () => page.update?.();

  let keyPromise = null;
  let serverKeyBytes = null;
  let serverReady = null; // null = not asked yet, true = available, false = error/off
  let planTimer = 0;
  let retryAfter = 0;
  let lastError = '';
  let blockedNotice = '';
  let cachedList = [];
  let inFlight = null;

  // Register the service worker quietly after load and handle { open: id } taps.
  if ('serviceWorker' in navigator) {
    const register = () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); };
    if (document.readyState === 'complete') register();
    else addEventListener('load', register, { once: true });

    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || !('open' in data)) return;
      const id = data.open;
      const exists = typeof id === 'string' && id && page.state.tasks.some((task) => task.id === id);
      location.hash = exists ? `#task/${id}` : '#today';
    });
  }

  function ensureKey() {
    if (keyPromise) return keyPromise;
    keyPromise = page.api('/api/nudge', { action: 'key' })
      .then((res) => {
        if (typeof res?.key !== 'string' || !res.key) throw new Error('missing key');
        serverKeyBytes = base64UrlToBytes(res.key);
        serverReady = true;
        return serverKeyBytes;
      })
      .catch(() => {
        serverReady = false;
        return null;
      })
      .finally(() => {
        notify();
      });
    return keyPromise;
  }

  function wordsFor(entry) {
    const task = page.state.tasks.find((item) => item && item.id === entry.id);
    if (!task) return typeof entry.words === 'string' ? entry.words : '';
    return sentence(entry.kind || 'again', page.state.chaser, task.title, nudgesHide());
  }

  function recordWordsMeta() {
    return {
      title: 'Chaser',
      nothing: t('nudgeNothing'),
      open: t('nudgeOpen'),
      later: t('nudgeLater'),
    };
  }

  function needsLocalWrite(rec, { visitor, push, list }) {
    if (!rec) return true;
    const meta = recordWordsMeta();
    if (rec.visitor !== visitor || rec.push !== push) return true;
    if (rec.title !== meta.title || rec.nothing !== meta.nothing || rec.open !== meta.open || rec.later !== meta.later) return true;
    const prevList = Array.isArray(rec.list) ? rec.list : [];
    return !sameList(prevList, list);
  }

  // Re-reads IndexedDB inside one readwrite transaction so entries added by sw.js and `shown` are preserved.
  async function writeSyncedRecord({ visitor, push, list, firstReadLabels, removedLabels, resetPush }) {
    const saved = await updateRecord((current) => {
      if (!nudgesOn()) return { result: null };
      const shown = Array.isArray(current?.shown) ? current.shown.filter(Number.isFinite) : [];
      const merged = list.map((item) => ({ ...item }));
      if (!resetPush && Array.isArray(current?.list)) {
        const knownLabels = new Set(merged.map((item) => item?.label).filter(Boolean));
        for (const item of current.list) {
          if (!item || typeof item !== 'object' || !Number.isFinite(item.at)) continue;
          const label = typeof item.label === 'string' ? item.label : '';
          if (!label || knownLabels.has(label) || removedLabels.has(label) || firstReadLabels.has(label)) continue;
          knownLabels.add(label);
          merged.push({ ...item });
        }
      }
      const value = { ...recordWordsMeta(), visitor, push, list: merged, shown };
      return { value, result: merged };
    });
    if (Array.isArray(saved)) cachedList = saved;
    return saved;
  }

  async function refreshCache() {
    try {
      const rec = await readRecord();
      cachedList = Array.isArray(rec?.list) ? rec.list : [];
    } catch {}
    return cachedList;
  }

  async function turnOff({ notice = '' } = {}) {
    clearTimeout(planTimer);
    page.state.nudges = { on: false, hide: nudgesHide() };
    page.save();
    blockedNotice = notice;
    cachedList = [];

    let labels = [];
    let visitor = page.state.visitor || '';
    let push = '';
    try {
      const rec = await readRecord();
      if (rec) {
        if (typeof rec.visitor === 'string' && rec.visitor) visitor = rec.visitor;
        if (typeof rec.push === 'string' && rec.push) push = rec.push;
        const now = Date.now();
        labels = (Array.isArray(rec.list) ? rec.list : [])
          .filter((item) => item && item.at > now && isLabel(item.label))
          .map((item) => item.label);
      }
    } catch {}

    try { await deleteRecord(); } catch {}

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager?.getSubscription();
        if (sub) await sub.unsubscribe();
      }
    } catch {}

    if (labels.length && visitor && push) {
      const unique = [...new Set(labels)];
      for (let i = 0; i < unique.length; i += MAX_CANCEL) {
        try {
          await page.api('/api/nudge', { action: 'plan', visitor, push, times: [], cancel: unique.slice(i, i + MAX_CANCEL) });
        } catch {}
      }
    }

    notify();
  }

  async function runSync({ fromTap = false } = {}) {
    if (!nudgesOn()) return;
    if (!hasPushSupport() || Notification.permission !== 'granted') {
      await turnOff({ notice: t('nudgeBlocked') });
      return;
    }

    if (fromTap) retryAfter = 0;
    const inBackoff = !fromTap && Date.now() < retryAfter;

    if (!serverKeyBytes) {
      if (inBackoff) return;
      await ensureKey();
      if (!serverKeyBytes) {
        retryAfter = Date.now() + TEN_MIN;
        return;
      }
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub || !sameBytes(sub.options?.applicationServerKey, serverKeyBytes)) {
      if (inBackoff) return;
      if (sub) await sub.unsubscribe().catch(() => {});
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKeyBytes });
    }
    if (!nudgesOn()) return;

    const push = sub.endpoint;
    const visitor = page.visitor();
    const rec = await readRecord();
    const prevList = Array.isArray(rec?.list) ? rec.list : [];
    const firstReadLabels = new Set(prevList.map((item) => item?.label).filter((label) => typeof label === 'string' && label));
    const prevPush = typeof rec?.push === 'string' ? rec.push : '';
    const pushChanged = Boolean(prevPush && prevPush !== push);

    const now = Date.now();
    const wanted = nudgeTimes({ tasks: page.state.tasks, ring: page.state.ring, now });

    let keep;
    let cancelLabels;
    let add;
    if (pushChanged) {
      keep = [];
      cancelLabels = [...firstReadLabels];
      add = wanted;
    } else {
      const settled = settle({ list: prevList, wanted, tasks: page.state.tasks, now });
      keep = settled.keep;
      cancelLabels = settled.cancel;
      add = settled.add;
    }

    const nextKeep = keep.map((item) => ({ ...item, words: wordsFor(item) }));
    const nowSec = Math.floor(Date.now() / 1000);
    const toAdd = add
      .filter((item) => {
        const sec = Math.floor(item.at / 1000);
        return sec >= nowSec + 30 && sec <= nowSec + NINETY_DAYS;
      })
      .slice(0, 6);

    const needsNet = cancelLabels.length > 0 || toAdd.length > 0;
    if (!needsNet) {
      if (needsLocalWrite(rec, { visitor, push, list: nextKeep })) {
        await writeSyncedRecord({ visitor, push, list: nextKeep, firstReadLabels, removedLabels: new Set(), resetPush: pushChanged });
        notify();
      } else {
        cachedList = prevList;
      }
      return;
    }

    const cancelSet = new Set(cancelLabels);
    const goneList = prevList
      .filter((item) => item && Number.isFinite(item.at) && item.at > now && cancelSet.has(item.label))
      .map((item) => ({ ...item, gone: true }));
    const pendingList = [...nextKeep, ...goneList];
    const pendingPush = cancelLabels.length > 0 && prevPush ? prevPush : push;

    // Write kept entries (new words) plus entries awaiting cancel (marked gone) before any network call or backoff return.
    if (needsLocalWrite(rec, { visitor, push: pendingPush, list: pendingList })) {
      await writeSyncedRecord({ visitor, push: pendingPush, list: pendingList, firstReadLabels, removedLabels: new Set(), resetPush: false });
      notify();
    }

    if (inBackoff) return;

    // Step 1: cancel removed labels first in chunks of at most 20, then write the record.
    const removed = new Set(cancelLabels.filter((label) => !isLabel(label)));
    const validToCancel = cancelLabels.filter(isLabel);
    for (let i = 0; i < validToCancel.length; i += MAX_CANCEL) {
      const chunk = validToCancel.slice(i, i + MAX_CANCEL);
      try {
        await page.api('/api/nudge', { action: 'plan', visitor, push, times: [], cancel: chunk });
        chunk.forEach((label) => removed.add(label));
      } catch (err) {
        retryAfter = Date.now() + TEN_MIN;
        lastError = err?.message || '';
        if (removed.size > 0) {
          const remaining = pendingList.filter((item) => !removed.has(item?.label));
          await writeSyncedRecord({ visitor, push: pendingPush, list: remaining, firstReadLabels, removedLabels: removed, resetPush: false });
          notify();
        }
        return;
      }
    }

    if (cancelLabels.length > 0 || pushChanged || needsLocalWrite(rec, { visitor, push, list: nextKeep })) {
      await writeSyncedRecord({ visitor, push, list: nextKeep, firstReadLabels, removedLabels: removed, resetPush: pushChanged });
    }

    // Step 2: add new times in a separate call, then write the record again with the returned labels.
    if (toAdd.length > 0) {
      const times = toAdd.map((item) => Math.floor(item.at / 1000));
      let planned;
      try {
        const res = await page.api('/api/nudge', { action: 'plan', visitor, push, times });
        planned = Array.isArray(res?.planned) ? res.planned : [];
      } catch (err) {
        retryAfter = Date.now() + TEN_MIN;
        lastError = err?.message || '';
        notify();
        return;
      }
      const bySec = new Map(toAdd.map((item) => [Math.floor(item.at / 1000), item]));
      const addedEntries = planned
        .filter((item) => Number.isFinite(item?.at) && typeof item?.label === 'string' && item.label && bySec.has(item.at))
        .map((item) => {
          const wantedItem = bySec.get(item.at);
          return { at: wantedItem.at, id: wantedItem.id, kind: wantedItem.kind, label: item.label, words: wordsFor(wantedItem) };
        });
      const finalList = [...nextKeep, ...addedEntries];
      // Use resetPush: false so anything the worker added between write 1 and write 2 is kept.
      const seen = new Set([...firstReadLabels, ...removed]);
      await writeSyncedRecord({ visitor, push, list: finalList, firstReadLabels: seen, removedLabels: removed, resetPush: false });
    }

    retryAfter = 0;
    lastError = '';
    notify();
  }

  function sync(options = {}) {
    if (!nudgesOn()) return Promise.resolve();
    const run = async () => {
      try { await runSync(options); } catch {}
    };
    if (navigator.locks?.request) {
      return navigator.locks.request('chaser-nudges', run).catch(() => {});
    }
    const next = (inFlight || Promise.resolve()).then(run, run);
    inFlight = next;
    return next.finally(() => { if (inFlight === next) inFlight = null; });
  }

  function plan() {
    clearTimeout(planTimer);
    if (!nudgesOn()) return;
    planTimer = setTimeout(() => { sync({ fromTap: false }); }, 2000);
  }

  async function turnOn() {
    if (isIphoneBrowserTab()) return { ok: false, reason: 'iphone' };
    if (!hasPushSupport()) return { ok: false, reason: 'unsupported' };
    if (!serverKeyBytes) return { ok: false, reason: 'unavailable' };

    // Must be the first await after the user tap for Safari.
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: permission === 'denied' ? 'refused' : 'dismissed' };

    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub || !sameBytes(sub.options?.applicationServerKey, serverKeyBytes)) {
        if (sub) await sub.unsubscribe().catch(() => {});
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKeyBytes });
      }
      blockedNotice = '';
      retryAfter = 0;
      lastError = '';
      page.state.nudges = { on: true, hide: nudgesHide() };
      page.save();
      clearTimeout(planTimer);
      await sync({ fromTap: true });
      notify();
      return { ok: true, error: lastError };
    } catch {
      return { ok: false, reason: 'failed' };
    }
  }

  function setHide(hide) {
    page.state.nudges = { on: nudgesOn(), hide: Boolean(hide) };
    page.save();
    if (nudgesOn()) {
      clearTimeout(planTimer);
      sync({ fromTap: true });
    }
    notify();
  }

  function nextFor(taskId) {
    const now = Date.now();
    let best = 0;
    for (const item of cachedList) {
      if (!item || item.gone || item.id !== taskId || !Number.isFinite(item.at) || item.at <= now) continue;
      if (!best || item.at < best) best = item.at;
    }
    return best;
  }

  return {
    plan,
    sync,
    turnOn,
    turnOff,
    setHide,
    ensureKey,
    refreshCache,
    nextFor,
    isOn: nudgesOn,
    isHide: nudgesHide,
    isAvailable: () => serverReady === true,
    isSupported: hasPushSupport,
    isIphoneTab: isIphoneBrowserTab,
    getBlocked: () => blockedNotice,
  };
}
