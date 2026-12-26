// The model only names the day a person said, as a short code. The calendar arithmetic happens here.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const iso = (date) => date.toISOString().slice(0, 10);

// code: today, tomorrow, day_after_tomorrow, in_10_days, fri, this_fri, next_fri, 5_jan or 5_jan_2027.
// today: YYYY-MM-DD. Anything else, an impossible date or a past one gives ''.
export function dayFromCode(code, today) {
  const at = new Date(today);
  const add = (days) => iso(new Date(at.getTime() + days * 86400000));
  code = String(code ?? '').trim().toLowerCase();

  const near = ['today', 'tomorrow', 'day_after_tomorrow'].indexOf(code);
  if (near >= 0) return add(near);

  let m = /^in_(\d{1,3})_days?$/.exec(code);
  if (m) return add(Number(m[1]));

  m = /^(this_|next_)?([a-z]{3})$/.exec(code);
  if (m && DAYS.includes(m[2])) {
    // The next one to come, never today. "Next Friday" is the one in next week, counting weeks from Monday.
    const ahead = (DAYS.indexOf(m[2]) - at.getUTCDay() + 7) % 7 || 7;
    const leftInWeek = (7 - at.getUTCDay()) % 7;
    return add(m[1] === 'next_' && ahead <= leftInWeek ? ahead + 7 : ahead);
  }

  m = /^(\d{1,2})_([a-z]{3})(?:_(\d{4}))?$/.exec(code);
  if (m && MONTHS.includes(m[2])) {
    const first = Number(m[3]) || at.getUTCFullYear();
    // With no year, take the next time that date comes round. 29 February can be eight years away.
    for (let year = first; year <= (m[3] ? first : first + 8); year++) {
      const date = new Date(Date.UTC(year, MONTHS.indexOf(m[2]), Number(m[1])));
      if (date.getUTCDate() === Number(m[1]) && iso(date) >= today) return iso(date);
    }
  }
  return '';
}
