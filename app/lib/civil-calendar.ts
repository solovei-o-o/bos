import { clientZone } from './callback-time.ts'

const dayMs = 86400000

// Use the same calendar boundaries for reports, the calendar picker and carrier history.
// Callers can map validation failures to their own error type.
export function civilCalendar(timeZone: string | null, badFilter:()=>Error=()=>new RangeError('Invalid calendar selection')) {
  if (timeZone !== null && !/^[a-z][a-z0-9/_.+-]{0,127}$/i.test(timeZone)) throw badFilter();
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('sv-SE', {
      timeZone: timeZone ?? clientZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
  } catch { throw badFilter(); }
  const wall = (at: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(at).map(part => [part.type, part.value]));
    return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  };
  const date = (at: number) => wall(at).slice(0, 10);
  const boundary = (input: string, dayOffset = 0) => {
    if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(input)) throw badFilter();
    const parsed = Date.parse(input + 'T00:00:00Z');
    if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== input) throw badFilter();
    const nominal = parsed + dayOffset * dayMs;
    const midnight = new Date(nominal).toISOString().slice(0, 19);
    const instants = [-1, 0, 1].map(days => {
      const nearby = nominal + days * dayMs;
      const offset = Date.parse(wall(nearby) + 'Z') - nearby;
      return nominal - offset;
    }).filter(instant => Number.isFinite(instant) && wall(instant) === midnight);
    if (instants.length) return new Date(Math.min(...instants)).toISOString();

    // Some zones skip midnight at a clock change. Use the first available instant
    // of the requested date, or the next date if the entire calendar day is skipped.
    const target = midnight.slice(0, 10);
    let before = nominal - 2 * dayMs, after = nominal + 2 * dayMs;
    while (after - before > 1) {
      const middle = Math.floor((before + after) / 2);
      if (date(middle) < target) before = middle;
      else after = middle;
    }
    return new Date(after).toISOString();
  };
  return { date, boundary };
}
