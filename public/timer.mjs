// The clock behind "Stay with me". It keeps the time it ends, not a countdown, so a refresh,
// a locked screen or a sleeping tab cannot make it wrong. now is always Date.now().
export const startTimer = (minutes, now) => ({ total: minutes * 60000, endsAt: now + minutes * 60000, paused: null });
export const timeLeft = (timer, now) => Math.min(timer.total, Math.max(0, timer.paused ?? timer.endsAt - now));
export const pauseTimer = (timer, now) => ({ ...timer, paused: timeLeft(timer, now) });
export const resumeTimer = (timer, now) => ({ ...timer, endsAt: now + timeLeft(timer, now), paused: null });

// 65000 -> "1:05". Rounded up, so it reads 0:00 only when the time is really up.
export function clock(ms) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
