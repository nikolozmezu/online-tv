import test from 'node:test';
import assert from 'node:assert/strict';
import { channels } from '../src/channels.js';
import { atTime, clamp, clock, dateText, dayName, DAY, entriesForDay, HOUR, midnight, preview, statusAt, hhmmss } from '../src/time.js';
import { normalize, parseTimestamp, validShows } from '../scripts/normalize.mjs';
import { silkUrl, sourceFor } from '../src/source.js';

const now = Date.parse('2027-01-01T20:10:00Z');
const list = [
  { start: now - 3 * HOUR, end: now - HOUR, title: '1' },
  { start: now - HOUR, end: now + HOUR, title: '2' },
  { start: now + HOUR, end: now + 2 * HOUR, title: '3' },
  { start: now + 2 * HOUR, end: now + 3 * HOUR, title: '4' },
];
const item = { channelId: 4, title: '  შესავალი   გადაცემა ', startTimestamp: '2027-01-01T23:10:00', endTimestamp: '2027-01-02T01:10:00' };

test('eight distinct stations use stable HTTPS endpoints', () => {
  assert.equal(channels.length, 8);
  for (const key of ['id', 'silk', 'magti']) assert.equal(new Set(channels.map(c => c[key])).size, 8);
  for (const ch of channels) {
    assert.equal(new URL(ch.source).protocol, 'https:');
    if (ch.stream) assert.equal(new URL(ch.stream).protocol, 'https:');
  }
});

test('Tbilisi midnight, New Year and a rollover show do not depend on local timezone', () => {
  assert.equal(clock(now, true), '00:10:00');
  assert.equal(midnight(now), Date.parse('2027-01-01T20:00:00Z'));
  assert.equal(dateText(now, true), 'შაბათი, 2 იანვარი');
  assert.equal(dateText(now - 2 * DAY), '31 დეკემბერი');
  assert.equal(dayName(now, now), 'დღეს');
  assert.equal(dayName(now + DAY, now), 'ხვალ');
  assert.equal(dayName(now - DAY, now), 'გუშინ');
  assert.deepEqual(entriesForDay(list, now - DAY), list.slice(0, 2));
  assert.deepEqual(entriesForDay(list, now), list.slice(1));
});

test('end times are exclusive and the strip spans midnight', () => {
  assert.equal(atTime(list, now), list[1]);
  assert.equal(atTime(list, list[1].end), list[2]);
  assert.deepEqual(preview(list, now), list.slice(0, 3));
  assert.deepEqual(preview(list, now).map(s => statusAt(s, now)), ['past', 'now', 'future']);
  assert.equal(atTime(list, now + DAY), undefined);
  assert.equal(atTime([list[0], list[2]], now), undefined);
  assert.deepEqual(preview([], now), []);
});

test('the guide discards malformed, duplicate and unrelated records, then sorts by time', () => {
  const next = { ...item, title: 'მოგზაურობა', startTimestamp: item.endTimestamp, endTimestamp: '2027-01-02T02:10:00' };
  const entries = normalize([next, null, item, item, { ...item, title: '  ' }, { ...next, startTimestamp: 'bad' },
    { ...item, channelId: 3 }, { ...item, endTimestamp: item.startTimestamp }], 4, now - DAY, now + DAY);
  assert.deepEqual(entries[0], { ...list[1], title: 'შესავალი გადაცემა' });
  assert.equal(entries.length, 2);
  assert.equal(entries[1].title, next.title);
  assert.ok(validShows(entries, now));
  assert.equal(validShows(entries, now + DAY), false);
  assert.throws(() => normalize({}, 4, now, now + DAY));
  assert.ok(Number.isNaN(parseTimestamp('2027-01-02T00:10:00Z')));
  assert.equal(parseTimestamp('2027-01-02T00:10:00.000'), now);
});

test('DVR starts at requested time, limiting long archive playlists', () => {
  const ch = channels[0];
  const live = sourceFor(ch, null, now);
  assert.equal(live.type, 'event');
  assert.equal(live.from, now - 1800000);
  assert.equal(live.at, null);
  const recent = sourceFor(ch, now - HOUR, now);
  assert.ok(recent.url.endsWith('/index-' + ((now - HOUR) / 1000) + '-now.m3u8'));
  const old = sourceFor(ch, now - DAY, now);
  assert.equal(old.type, 'part');
  assert.ok(old.url.endsWith('-7200.m3u8'));
  assert.equal(sourceFor(ch, now + 5000, now).at, null);
  assert.equal(sourceFor(ch, null, now, false, false).type, 'live');
  assert.equal(sourceFor(ch, now - HOUR, now, false, false).type, 'frame');
  assert.equal(sourceFor(ch, null, now, true).type, 'frame');
});

test('public embed deep links preserve the instant and avoid user credentials', () => {
  for (const ch of channels) {
    const url = new URL(silkUrl(ch, now, true));
    assert.equal(url.origin, 'https://tv-new.silkgo.ge');
    assert.equal(url.searchParams.get('chan'), ch.silk);
    assert.equal(url.searchParams.get('playerMuted'), 'true');
    const instant = Date.parse(url.searchParams.get('date') + 'T' + url.searchParams.get('time'));
    assert.equal(instant, now);
    assert.equal(new URL(silkUrl(ch, null, false)).searchParams.has('time'), false);
  }
  assert.equal(sourceFor(channels[2], now - HOUR, now).type, 'frame');
  assert.equal(sourceFor(channels[6], now - HOUR, now).type, 'frame');
});

test('seek bounds and elapsed time remain readable', () => {
  assert.equal(hhmmss(15330), '00:15');
  assert.equal(hhmmss(-3723000), '1:02:03');
  assert.equal(clamp(9, 0, 1), 1);
  assert.equal(clamp(-9, 0, 1), 0);
});
