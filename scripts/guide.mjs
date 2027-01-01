import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { channels, guidePage } from '../src/channels.js';
import { DAY, midnight, atTime, dateText, clock } from '../src/time.js';
import { normalize, validShows } from './normalize.mjs';

const now = Date.now();
const from = midnight(now) - 2 * DAY;
const to = midnight(now) + 5 * DAY;
const cache = '.cache/guide.json';
const endpoint = 'https://www.magticom.ge/request/channel-program.php';
const previouslyPublished = 'https://nikolozmezu.github.io/online-tv/guide.json';

async function fetchChannel(channel) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Referer: guidePage, Accept: 'application/json' },
    body: new URLSearchParams({
      channelId: String(channel.magti),
      start: String(from / 1000), end: String(to / 1000),
    }),
    signal: AbortSignal.timeout(16000),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const shows = normalize(await response.json(), channel.magti, from, to);
  if (!validShows(shows, now)) throw new Error('No current listings');
  return shows;
}

async function getPrevious() {
  try { return JSON.parse(await readFile(cache, 'utf8')); } catch { /* Fresh build. */ }
  if (process.env.GITHUB_ACTIONS) {
    try {
      const response = await fetch(previouslyPublished, { signal: AbortSignal.timeout(10000) });
      if (response.ok) return await response.json();
    } catch { /* First deployment or temporarily offline. */ }
  }
  return {};
}

const previous = await getPrevious();
const guide = { generated: now, channels: {} };
let updated = 0;
const queue = channels.slice();
async function worker() {
  while (queue.length) {
    const channel = queue.shift();
    const id = channel.id;
    const old = previous?.channels?.[id];
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const shows = await fetchChannel(channel);
        guide.channels[id] = { updated: now, shows };
        updated++;
        break;
      } catch (e) {
        console.warn(id, e.cause?.message || e.message);
        if (attempt < 2) await delay(1200 * (attempt + 1));
      }
    }
    if (!guide.channels[id] && validShows(old?.shows, now)) {
      console.warn(id, 'Keeping cached listings');
      guide.channels[id] = old;
    }
    const entries = guide.channels[id]?.shows || [];
    const last = entries[entries.length - 1];
    console.log(id, entries.length, atTime(entries, now)?.title ?? '—',
      last ? '→ ' + dateText(last.end) + ' ' + clock(last.end) : '');
    await delay(250);
  }
}

await Promise.all([worker(), worker()]);
if (!updated || Object.keys(guide.channels).length < channels.length - 1) {
  throw new Error('Insufficient guide coverage. Keeping the previous build.');
}
await mkdir('.cache', { recursive: true });
await writeFile(cache + '.tmp', JSON.stringify(guide));
await rename(cache + '.tmp', cache);
