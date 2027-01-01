export const SECOND = 1000;
export const HOUR = 3600 * SECOND;
export const DAY = 24 * HOUR;
const tbilisiOffset = 4 * HOUR;
const months = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი',
  'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const weekdays = ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'];

export const pad = value => String(value).padStart(2, '0');

// Georgian programme listings use UTC+04 throughout the year. Avoid depending on
// the TV's local timezone, language pack, or an installed Intl timezone database.
export function midnight(ms) {
  return Math.floor((ms + tbilisiOffset) / DAY) * DAY - tbilisiOffset;
}

export function clock(ms, seconds = false) {
  const d = new Date(ms + tbilisiOffset);
  return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) +
    (seconds ? ':' + pad(d.getUTCSeconds()) : '');
}

export function dateText(ms, full = false) {
  const d = new Date(ms + tbilisiOffset);
  const date = d.getUTCDate() + ' ' + months[d.getUTCMonth()];
  return full ? weekdays[d.getUTCDay()] + ', ' + date : date;
}

export function dayName(ms, now) {
  const diff = midnight(ms) - midnight(now);
  if (diff === 0) return 'დღეს';
  if (diff === DAY) return 'ხვალ';
  if (diff === -DAY) return 'გუშინ';
  return dateText(ms);
}

export function hhmmss(ms) {
  const s = Math.floor(Math.abs(ms) / SECOND);
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') +
    pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
}

export const statusAt = (show, now) => show.end <= now ? 'past' : show.start > now ? 'future' : 'now';
export const atTime = (shows, time) => shows.find(show => show.start <= time && time < show.end);
export const timeRange = show => clock(show.start) + ' – ' + clock(show.end);
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export function entriesForDay(shows, date) {
  const start = midnight(date);
  return shows.filter(show => show.start < start + DAY && show.end > start);
}

// Keep the closest older and newer shows even across midnight or a schedule gap.
export function preview(shows, now) {
  let i = shows.findIndex(s => s.end > now);
  if (i === -1) i = shows.length;
  return shows.slice(Math.max(0, i - 1), i + 2);
}
