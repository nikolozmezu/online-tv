import { DAY } from '../src/time.js';

// The public Magti guide returns local wall-clock timestamps without an offset.
export function parseTimestamp(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(s)) return NaN;
  return Date.parse(s + '+04:00');
}

export function normalize(items, channelId, from, to) {
  if (!Array.isArray(items)) throw new TypeError('Invalid programme response');
  const entries = new Map();
  for (const item of items) {
    if (!item || Number(item.channelId) !== channelId) continue;
    const start = parseTimestamp(item.startTimestamp);
    const end = parseTimestamp(item.endTimestamp);
    const title = typeof item.title === 'string' ? item.title.replace(/\s+/g, ' ').trim() : '';
    if (!title || !(end > start && end - start <= 2 * DAY && end > from && start < to)) continue;
    entries.set(start, { start, end, title });
  }
  return [...entries.values()].sort((a, b) => a.start - b.start);
}

export function validShows(shows, now) {
  return Array.isArray(shows) && shows.length > 0 && shows.every(s =>
    typeof s?.title === 'string' && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    && shows.some(s => s.end > now && s.start < now + DAY);
}
