import { silkOrigin } from './channels.js';
import { HOUR, SECOND, pad } from './time.js';

// The embedded player parses date and time in the viewer's local timezone.
// Start with an absolute programme timestamp, even if the viewer is abroad.
export function silkUrl(channel, position, muted) {
  const url = new URL('/embed.html', silkOrigin);
  url.searchParams.set('chan', channel.silk);
  if (muted) url.searchParams.set('playerMuted', 'true');
  if (position != null) {
    const d = new Date(position);
    url.searchParams.set('date', [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-'));
    url.searchParams.set('time', [pad(d.getHours()), pad(d.getMinutes()), pad(d.getSeconds())].join(':'));
  }
  return url.href;
}

// A bounded playlist keeps long-running TV sessions and older replays light.
// Older shows play in two-hour blocks. onended attaches the next block.
export function sourceFor(channel, position, now, useEmbed = false, canDvr = true) {
  const at = position != null && position < now - 12 * SECOND ? position : null;
  const dvr = channel.archive && canDvr;
  if (!channel.stream || useEmbed || (at !== null && !dvr)) {
    return { type: 'frame', at };
  }
  if (!dvr) return { type: 'live', url: channel.stream + '/index.m3u8', at: null };
  const from = Math.floor((at ?? (now - 30 * 60 * SECOND)) / SECOND);
  const part = at != null && now - at > 2 * HOUR + 60 * SECOND;
  return {
    type: part ? 'part' : 'event',
    url: channel.stream + '/index-' + from + '-' + (part ? '7200' : 'now') + '.m3u8',
    at, from: from * SECOND,
  };
}
