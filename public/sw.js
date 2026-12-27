// Service worker for Chaser: shows scheduled nudges, handles snooze/open taps, and serves the offline page.
'use strict';

var DB_NAME = 'chaser';
var DB_VERSION = 1;
var STORE = 'kv';
var KEY = 'nudges';
var OFFLINE_CACHE = 'chaser-offline-1';
var OFFLINE_URL = '/offline.html';
var ICON = '/icons/icon-192.png';
var BADGE = '/icons/badge-96.png';
var MINUTE = 60 * 1000;
var TWO_MIN = 2 * MINUTE;
var SIX_HOURS = 6 * 60 * MINUTE;
var ONE_HOUR = 60 * MINUTE;
var MAX_SHOWN = 30;

function asText(value, fallback) {
  return typeof value === 'string' && value ? value : fallback;
}

function asRecord(raw) {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
}

function quietUntil(ms) {
  var date = new Date(ms);
  var hour = date.getHours();
  if (hour >= 21) return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 8).getTime();
  if (hour < 8) return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8).getTime();
  return ms;
}

function openDb() {
  return new Promise(function (resolve, reject) {
    var req = self.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = function () {
      var db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error || new Error('db open failed')); };
  });
}

// Runs read and optional write in one transaction so a page saving at the same moment is not lost.
function updateNudges(mutate) {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readwrite');
      var store = tx.objectStore(STORE);
      var getReq = store.get(KEY);
      var result;
      var failed = false;

      getReq.onerror = function () {
        failed = true;
        reject(getReq.error || new Error('db get failed'));
      };
      getReq.onsuccess = function () {
        try {
          var out = mutate(asRecord(getReq.result));
          result = out && out.result;
          if (out && Object.prototype.hasOwnProperty.call(out, 'value')) {
            var putReq = store.put(out.value, KEY);
            putReq.onerror = function () {
              failed = true;
              reject(putReq.error || new Error('db put failed'));
            };
          }
        } catch (err) {
          failed = true;
          try { tx.abort(); } catch (e) {}
          reject(err);
        }
      };
      tx.oncomplete = function () { if (!failed) resolve(result); };
      tx.onerror = function () { if (!failed) reject(tx.error || new Error('db tx failed')); };
      tx.onabort = function () { if (!failed) reject(tx.error || new Error('db tx aborted')); };
    }).then(function (value) {
      try { db.close(); } catch (e) {}
      return value;
    }, function (err) {
      try { db.close(); } catch (e) {}
      throw err;
    });
  });
}

function readNudges() {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readonly');
      var req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = function () { resolve(asRecord(req.result)); };
      req.onerror = function () { reject(req.error || new Error('db get failed')); };
      tx.onabort = function () { reject(tx.error || new Error('db tx aborted')); };
    }).then(function (value) {
      try { db.close(); } catch (e) {}
      return value;
    }, function (err) {
      try { db.close(); } catch (e) {}
      throw err;
    });
  });
}

function nothingNotice(rec) {
  return {
    title: asText(rec && rec.title, 'Chaser'),
    options: {
      body: asText(rec && rec.nothing, 'Chaser'),
      tag: 'chaser-nothing',
      icon: ICON,
      badge: BADGE,
      data: {},
    },
  };
}

function nudgeNotice(rec, item) {
  var title = asText(rec && rec.title, 'Chaser');
  var id = item && (typeof item.id === 'string' || typeof item.id === 'number') ? String(item.id) : '';
  var words = asText(item && item.words, title);
  var open = asText(rec && rec.open, 'Open');
  var later = asText(rec && rec.later, 'Later');
  return {
    title: title,
    options: {
      body: words,
      tag: 'chaser-' + id,
      icon: ICON,
      badge: BADGE,
      data: { id: id, words: words },
      actions: [
        { action: 'open', title: open },
        { action: 'later', title: later },
      ],
    },
  };
}

function handlePush() {
  var now = Date.now();
  return updateNudges(function (rec) {
    if (!rec) return { result: nothingNotice(null) };
    var list = Array.isArray(rec.list) ? rec.list : [];
    var shown = Array.isArray(rec.shown) ? rec.shown.filter(Number.isFinite) : [];
    var shownSet = new Set(shown);
    var due = list.filter(function (item) {
      return item && typeof item === 'object'
        && !item.gone
        && Number.isFinite(item.at)
        && item.at >= now - SIX_HOURS
        && item.at <= now + TWO_MIN
        && !shownSet.has(item.at);
    });
    if (!due.length) return { result: nothingNotice(rec) };

    var latest = due.reduce(function (best, item) {
      return item.at >= best.at ? item : best;
    });
    var nextShown = Array.from(new Set(shown.concat(due.map(function (item) { return item.at; })))).slice(-MAX_SHOWN);
    var next = Object.assign({}, rec, { shown: nextShown });
    return { value: next, result: nudgeNotice(rec, latest) };
  }).catch(function () {
    return nothingNotice(null);
  }).then(function (notice) {
    return self.registration.showNotification(notice.title, notice.options);
  });
}

function reshow(note, rec) {
  var data = note && note.data && typeof note.data === 'object' ? note.data : {};
  var title = asText(rec && rec.title, asText(note && note.title, 'Chaser'));
  var id = typeof data.id === 'string' || typeof data.id === 'number' ? String(data.id) : '';
  var words = asText(data.words, asText(note && note.body, title));
  var open = asText(rec && rec.open, 'Open');
  var later = asText(rec && rec.later, 'Later');
  return self.registration.showNotification(title, {
    body: words,
    tag: asText(note && note.tag, 'chaser-' + id),
    icon: ICON,
    badge: BADGE,
    data: { id: id, words: words },
    actions: [
      { action: 'open', title: open },
      { action: 'later', title: later },
    ],
  });
}

function handleLater(note) {
  var data = note && note.data && typeof note.data === 'object' ? note.data : {};
  var id = typeof data.id === 'string' || typeof data.id === 'number' ? String(data.id) : '';
  var words = asText(data.words, asText(note && note.body, ''));
  var laterMs = Math.ceil(quietUntil(Date.now() + ONE_HOUR) / MINUTE) * MINUTE;
  var laterSec = Math.floor(laterMs / 1000);
  var savedRec = null;

  return readNudges().then(function (rec) {
    savedRec = rec;
    if (!rec || typeof rec.visitor !== 'string' || typeof rec.push !== 'string') {
      throw new Error('missing push details');
    }
    return fetch('/api/nudge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'plan',
        visitor: rec.visitor,
        push: rec.push,
        times: [laterSec],
      }),
    });
  }).then(function (res) {
    if (!res || !res.ok) throw new Error('plan failed');
    return res.json();
  }).then(function (body) {
    var planned = body && Array.isArray(body.planned) ? body.planned[0] : null;
    if (!planned || !Number.isFinite(planned.at) || typeof planned.label !== 'string' || !planned.label) {
      throw new Error('invalid plan');
    }
    var entry = { at: planned.at * 1000, id: id, words: words, label: planned.label };
    return updateNudges(function (current) {
      if (!current) return { result: null };
      var list = Array.isArray(current.list) ? current.list.slice() : [];
      list.push(entry);
      return { value: Object.assign({}, current, { list: list }), result: entry };
    });
  }).catch(function () {
    return reshow(note, savedRec);
  });
}

function handleOpen(id) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    var origin = self.location && self.location.origin;
    var win = list.find(function (client) {
      if (!origin || !client || !client.url) return Boolean(client);
      try { return new URL(client.url).origin === origin; } catch (e) { return false; }
    });
    if (win) {
      return Promise.resolve(win.focus()).then(function () {
        win.postMessage({ open: id });
      });
    }
    var target = id ? '/#task/' + encodeURIComponent(id) : '/#today';
    return self.clients.openWindow(target);
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    self.caches.open(OFFLINE_CACHE).then(function (cache) {
      return fetch(OFFLINE_URL, { cache: 'reload' }).then(function (res) {
        if (!res || !res.ok) throw new Error('offline fetch failed');
        return cache.put(OFFLINE_URL, res);
      });
    }).then(function () {
      return self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    self.caches.keys().then(function (names) {
      return Promise.all(
        names
          .filter(function (name) { return name.startsWith('chaser-') && name !== OFFLINE_CACHE; })
          .map(function (name) { return self.caches.delete(name); }),
      );
    }).then(function () {
      return self.clients.claim();
    }),
  );
});

self.addEventListener('fetch', function (event) {
  if (!event.request || event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).catch(function () {
      return self.caches.open(OFFLINE_CACHE).then(function (cache) {
        return cache.match(OFFLINE_URL).then(function (res) {
          return res || Response.error();
        });
      });
    }),
  );
});

self.addEventListener('push', function (event) {
  event.waitUntil(handlePush());
});

self.addEventListener('notificationclick', function (event) {
  var note = event.notification;
  if (note && typeof note.close === 'function') note.close();
  if (event.action === 'later') {
    event.waitUntil(handleLater(note));
    return;
  }
  var data = note && note.data && typeof note.data === 'object' ? note.data : {};
  var id = typeof data.id === 'string' || typeof data.id === 'number' ? String(data.id) : '';
  event.waitUntil(handleOpen(id));
});
