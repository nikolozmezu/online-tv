import { HOUR, SECOND } from './time.js';

// A bounded playlist keeps long-running TV sessions and older replays light.
// Older shows play in two-hour blocks. onended attaches the next block.
export function sourceFor(channel, position, now, useEmbed = false, canDvr = true) {
  const at = position != null && position < now - 12 * SECOND ? position : null;
  // MarTV exposes a channel page with its own guide. It does not publish
  // programme permalinks. Preserve the requested time in our guide header.
  if (channel.mar && (!channel.stream || useEmbed || (at !== null && !channel.archive))) {
    return { type: 'frame', url: 'https://tv.mar.tv/' + channel.mar, at };
  }
  if (!channel.archive || (!canDvr && at === null)) {
    return { type: 'live', url: channel.stream + '/index.m3u8', at: null };
  }
  const from = Math.floor((at ?? (now - 30 * 60 * SECOND)) / SECOND);
  const part = at != null && now - at > 2 * HOUR + 60 * SECOND;
  return {
    type: part ? 'part' : 'event',
    url: channel.stream + '/index-' + from + '-' + (part ? '7200' : 'now') + '.m3u8',
    at, from: from * SECOND,
  };
}
