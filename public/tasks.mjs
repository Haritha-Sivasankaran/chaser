// What the browser remembers, which task to suggest, and the count of finished steps. Dates are YYYY-MM-DD.

const DAY = 86400000;
const daysBefore = (date, days) => new Date(Date.parse(date) - days * DAY).toISOString().slice(0, 10);

// Anything saved by an older version is kept as it is. It simply has no wins yet.
export const loadState = (saved, language) => ({ ...saved, language: saved.language || language, tasks: saved.tasks || [], timer: saved.timer || null, wins: saved.wins || {}, stamps: saved.stamps || [] });

const nextStep = (task) => task.steps.find((s) => !s.done)?.text || '';

// The nearest date first, then the longest wait, then the shortest next step.
// Tasks saved before `added` existed count as the ones that have waited longest.
export function pickTask(tasks, today, skipped = []) {
  const waiting = tasks.filter((x) => !x.done && (!x.remindOn || x.remindOn <= today));
  const left = waiting.filter((x) => !skipped.includes(x.id));
  const [task, second] = left.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999')
    || (a.added || 0) - (b.added || 0) || nextStep(a).length - nextStep(b).length);
  if (!task) return null;
  const why = task.deadline && task.deadline < today ? 'whyLate'
    : task.deadline === today ? 'whyToday'
    : waiting.length === 1 ? 'whyOnly'
    : task.deadline && task.deadline !== second?.deadline ? 'whyDate'
    : !second || (task.added || 0) < (second.added || 0) ? 'whyWaited'
    : 'whyShort';
  return { task, why };
}

// Ticks or unticks a step and keeps the count for the day it was finished. Only the last seven days are kept.
export function tick(state, step, done, today) {
  if (step.done === done) return;
  step.done = done;
  const { wins } = state;
  if (done) {
    step.doneOn = today;
    wins[today] = (wins[today] || 0) + 1;
  } else {
    if (wins[step.doneOn]) wins[step.doneOn] -= 1;
    delete step.doneOn;
  }
  for (const day of Object.keys(wins)) if (day < daysBefore(today, 6) || !wins[day]) delete wins[day];
}

// One stamp for each finished task, in the order they were finished. Deleting a finished task keeps its stamp.
// Opening a task again takes its stamp back, so a tick by mistake does not count.
export function stampTrips(state) {
  const kept = state.stamps.filter((s) => state.tasks.find((x) => x.id === s.task)?.done !== false);
  const fresh = state.tasks.filter((x) => x.done && !kept.some((s) => s.task === x.id));
  state.stamps = [...kept, ...fresh.map((x) => ({ task: x.id, on: x.steps.map((s) => s.doneOn || '').sort().at(-1) || '' })).sort((a, b) => a.on.localeCompare(b.on))];
}

// The last seven days: steps for each day, the numbers of the stamps earned, and the finished tasks still in the list.
export function weekOf(state, today) {
  const days = lastSevenDays(state.wins, today);
  const from = days[0].date;
  const stamps = state.stamps.flatMap((s, i) => (s.on >= from ? [i] : []));
  const finished = stamps.map((i) => state.tasks.find((x) => x.id === state.stamps[i].task)?.title).filter(Boolean);
  return { days, steps: days.reduce((sum, day) => sum + day.steps, 0), stamps, finished };
}

export const lastSevenDays = (wins, today) => [6, 5, 4, 3, 2, 1, 0].map((ago) => {
  const date = daysBefore(today, ago);
  return { date, steps: wins[date] || 0 };
});
