export const garageZone = 'America/Los_Angeles';
export const garageServiceCompany = 'Emergency Workers Co';
export const garageIssues = /** @type {const} */ (['Broken spring', 'Motor issue', 'Off track', 'Broken cable', "Won't open/close", 'Other']);

const hour = value => String(value).padStart(2, '0') + ':00';
export const garageWindows = Array.from({length: 12}, (_, i) => ({
  start: hour(i + 7), end: hour(i + 9), exception: i === 0 ? 'early' : i === 11 ? 'late' : null,
}));
const laClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: garageZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});

export function garageAppointmentDates(now = new Date()) {
  const [today, time] = laClock.format(now).split(' ');
  const cursor = new Date(today + 'T12:00:00Z');
  if (time >= garageWindows[garageWindows.length - 1].start) cursor.setUTCDate(cursor.getUTCDate() + 1);
  const dates = [];
  while (dates.length < 10) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function garageAvailableWindows(date, now = new Date()) {
  if (!garageAppointmentDates(now).includes(date)) return [];
  const [today, time] = laClock.format(now).split(' ');
  return date === today ? garageWindows.filter(w => w.start > time) : garageWindows;
}

export function garageAddressZip(address) {
  if (typeof address !== 'string' || address.length > 500 || /[\u0000-\u001f\u007f]/.test(address)) return '';
  const zip = /\b(\d{5})(?:-\d{4})?\s*$/.exec(address);
  if (!zip) return '';
  const street = address.slice(0, zip.index).trim();
  // A city and ZIP alone cannot identify the door the technician should visit.
  return /^(?=.*\d)(?=.*\p{L})/u.test(street.split(',')[0]) ? zip[1] : '';
}

export function normalizeGarageEmergency(raw, now = new Date()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).some(k => !['address','date','window','company','issues','notes'].includes(k))) return null;
  const {address, date, window, company, issues, notes} = raw;
  if (!garageAddressZip(address) || company !== garageServiceCompany ||
      !garageAvailableWindows(date, now).some(w => w.start === window)) return null;
  if (!Array.isArray(issues) || issues.length > garageIssues.length || new Set(issues).size !== issues.length ||
      issues.some(issue => !garageIssues.includes(issue))) return null;
  if (typeof notes !== 'string' || notes.length > 500 || /[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f]/.test(notes)) return null;
  const summary = notes.trim().replace(/\r\n?/g, '\n');
  if ((!issues.length || issues.includes('Other')) && !summary) return null;
  return {address:address.trim(), date, window, company, issues:garageIssues.filter(issue=>issues.includes(issue)), notes:summary};
}
