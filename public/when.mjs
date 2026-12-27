// When Chaser should nudge for open tasks and reminders. Pure functions, local time, no DOM.

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MIN_AHEAD = 2 * MINUTE;
const MAX_AHEAD = 85 * DAY;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseLocalDate(text) {
  const match = typeof text === 'string' && DATE.exec(text);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(y, m - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) return null;
  return { y, m, d };
}

function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Moves times from 21:00 through 07:59 forward to the next local 08:00.
export function quietUntil(ms) {
  const date = new Date(ms);
  const hour = date.getHours();
  if (hour >= 21) return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 8).getTime();
  if (hour < 8) return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8).getTime();
  return ms;
}

const byPriority = (a, b) => (a.kind === 'again' ? 0 : 1) - (b.kind === 'again' ? 0 : 1)
  || (a.deadline || '9999').localeCompare(b.deadline || '9999')
  || a.at - b.at;

// Picks up to 6 nudge times (at most 2 per local day, 1 per minute) within 2 minutes to 85 days from now.
export function nudgeTimes({ tasks = [], ring = null, now = Date.now() } = {}) {
  const list = Array.isArray(tasks) ? tasks : [];
  const today = dayKey(now);
  const candidates = [];

  const add = (rawAt, id, kind, deadline) => {
    if (!Number.isFinite(rawAt)) return;
    const at = Math.floor(quietUntil(rawAt) / MINUTE) * MINUTE;
    if (at < now + MIN_AHEAD || at > now + MAX_AHEAD) return;
    candidates.push({ at, id, kind, deadline: deadline || '' });
  };

  for (const task of list) {
    if (!task || task.done) continue;
    const deadline = parseLocalDate(task.deadline);
    if (deadline) {
      add(new Date(deadline.y, deadline.m - 1, deadline.d - 1, 19).getTime(), task.id, 'eve', task.deadline);
      add(new Date(deadline.y, deadline.m - 1, deadline.d, 9).getTime(), task.id, 'morning', task.deadline);
    }
    const remind = parseLocalDate(task.remindOn);
    if (remind && task.remindOn > today) {
      add(new Date(remind.y, remind.m - 1, remind.d, 9).getTime(), task.id, 'again', task.deadline);
    }
  }

  if (ring && ring.id != null && Number.isFinite(ring.at)) {
    const task = list.find((t) => t && !t.done && t.id === ring.id);
    if (task) add(ring.at, task.id, 'again', task.deadline);
  }

  candidates.sort(byPriority);
  const seenMinute = new Set();
  const perDay = new Map();
  const chosen = [];

  for (const item of candidates) {
    if (seenMinute.has(item.at)) continue;
    const day = dayKey(item.at);
    const count = perDay.get(day) || 0;
    if (count >= 2) continue;
    seenMinute.add(item.at);
    perDay.set(day, count + 1);
    chosen.push({ at: item.at, id: item.id, kind: item.kind });
  }

  return chosen.sort((a, b) => a.at - b.at).slice(0, 6);
}
