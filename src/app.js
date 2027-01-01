import { channels } from './channels.js';
import { Player } from './player.js';
import { decorate } from './icons.js';
import { atTime, preview, clock, dateText, timeRange, clamp, hhmmss, SECOND, DAY } from './time.js';
import { $, makeChannel, emptyGuide, setIcon, showButton, storageGet, storageSet, Panel } from './ui.js';
import { bindRemote } from './remote.js';

decorate();
const screen = $('screen');
const last = storageGet('channel', '');
let selected = channels.find(c => c.id === last) || channels[0];
const saved = storageGet('favorites', []);
const favorites = new Set(Array.isArray(saved) ? saved : []);
let onlyFavorites = false;
let expandOnPlay = storageGet('expand', false) === true;
let listings = {};
let guideState = 'loading';
let visiblePreview = '';
let currentMinute = -1;
let expanded = false;
const hideDelay = 3000;
let hideTimer, noticeTimer, seekSelection;
let holding = false;
let pointerX, pointerY;
const stationButtons = new Map();
const player = new Player($('picture'), renderPlayer, notice);
const panel = new Panel(
  time => start(selected, time),
  useEmbed => start(selected, null, useEmbed),
  () => {
    expandOnPlay = !expandOnPlay;
    storageSet('expand', expandOnPlay);
    return expandOnPlay;
  },
  () => wake(),
);

const programs = (ch = selected) => listings[ch.id]?.shows || [];
const activeButton = () => stationButtons.get(selected.id);
const visibleChannels = () => channels.filter(ch => !onlyFavorites || favorites.has(ch.id));

function notice(text) {
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  $('notice').hidden = false;
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 2100);
}

function wake() {
  clearTimeout(hideTimer);
  screen.classList.remove('quiet');
  if (holding || seekSelection) return;
  hideTimer = setTimeout(() => {
    if (panel.opened || holding || seekSelection || player.mode === 'error') return;
    $('position').hidden = true;
    screen.classList.add('quiet');
  }, hideDelay);
}

function pointerMoved(event) {
  // TV browsers may emit another move at the same coordinates when an
  // overlay fades under a parked pointer. Only physical motion restarts it.
  if (event.clientX === pointerX && event.clientY === pointerY) return;
  pointerX = event.clientX;
  pointerY = event.clientY;
  wake();
}

function endHold() {
  if (!holding) return;
  holding = false;
  // Some TV browsers skip "change" if a drag ends on its initial value.
  if (seekSelection) commitSeek();
  else wake();
}

function setExpanded(value) {
  expanded = value;
  document.body.classList.toggle('expanded', expanded);
  setIcon($('expand'), value ? 'shrink' : 'expand', value ? 'შემცირება' : 'სრული ეკრანი');
  if (!value) {
    const target = player.frame ? $('embedded-expand') : $('expand');
    target.focus({ preventScroll: true });
  }
  wake();
}

function fullscreen() {
  if (expanded) {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    setExpanded(false);
    return;
  }
  // CSS also fills the viewport on TV browsers without the Fullscreen API.
  setExpanded(true);
  try {
    const req = screen.requestFullscreen || screen.webkitRequestFullscreen;
    req?.call(screen)?.catch(() => {});
  } catch { /* The CSS view is already active. */ }
  focusPlayer();
}

function focusPlayer() {
  // Keep remote focus in the parent until the viewer deliberately enters
  // the cross-origin player. Its own controls remain pointer-accessible.
  const target = player.frame ? (expanded ? $('leave-frame') : $('embedded-expand')) :
    (player.mode === 'error' ? $('retry') : $('play'));
  target.focus({ preventScroll: true });
}

function start(channel, time = null, useEmbed = false) {
  if (!channel) return;
  selected = channel;
  seekSelection = null;
  $('position').hidden = true;
  $('notice').hidden = true;
  storageSet('channel', channel.id);
  if (onlyFavorites && !favorites.has(channel.id)) filter(false);
  player.tune(channel, time, useEmbed);
  renderGuide();
  if (expandOnPlay && !expanded) fullscreen();
  else if (expanded) focusPlayer();
  else if (document.activeElement === document.body || document.activeElement?.closest('#preview')) {
    activeButton().focus({ preventScroll: true });
  }
  if (!expanded && screen.getBoundingClientRect().top < -1) {
    screen.scrollIntoView({ block: 'start' });
  }
  wake();
}

function selectChannel(channel) {
  if (selected === channel && player.mode === 'watching') {
    player.toggle();
    return;
  }
  start(channel);
}

function togglePlay() {
  if (player.video) player.toggle();
  else if (player.frame) player.frame.focus();
  else start(selected);
  wake();
}

function stepChannel(step) {
  const list = visibleChannels();
  if (!list.length) return;
  const index = list.indexOf(selected);
  start(list[(index + step + list.length) % list.length]);
  if (!expanded) activeButton().focus();
}

function seekTo(target) {
  const t = clamp(target, Date.now() - 2 * DAY, Date.now());
  if (player.mode === 'idle' || player.mode === 'error') start(selected, t);
  else player.seek(t);
  if (player.mode !== 'frame') {
    notice(t >= Date.now() - 12 * SECOND ? 'პირდაპირი ეთერი' : clock(t, true));
  }
  wake();
}

function jump(seconds) {
  if (seconds > 0 && (player.mode === 'idle' || (player.atLiveEdge && player.playing))) {
    notice('უკვე პირდაპირ ეთერში ხარ');
    return;
  }
  if (player.mode === 'idle' && selected.archive && seconds < 0) {
    // The actual live edge can be tens of seconds behind the TV's clock.
    start(selected);
    const video = player.video;
    video?.addEventListener('playing', () => {
      if (player.video === video) seekTo(player.position + seconds * SECOND);
    }, { once: true });
    return;
  }
  seekTo(player.position + seconds * SECOND);
}

function updateFavorite() {
  const saved = favorites.has(selected.id);
  const label = saved ? 'რჩეულებიდან ამოშლა' : 'რჩეულებში დამატება';
  for (const id of ['favorite', 'embedded-favorite']) {
    $(id).setAttribute('aria-pressed', String(saved));
    $(id).setAttribute('aria-label', label);
    $(id).title = label;
  }
}

function toggleFavorite() {
  if (favorites.has(selected.id)) favorites.delete(selected.id);
  else favorites.add(selected.id);
  storageSet('favorites', Array.from(favorites));
  updateFavorite();
  renderChannels();
  notice(favorites.has(selected.id) ? 'დაემატა რჩეულებს' : 'ამოიშალა რჩეულებიდან');
  wake();
}

function filter(savedOnly) {
  onlyFavorites = savedOnly;
  $('favorites').setAttribute('aria-pressed', String(savedOnly));
  $('all').setAttribute('aria-pressed', String(!savedOnly));
  renderChannels();
}

for (const [index, ch] of channels.entries()) {
  const el = makeChannel(ch, index, selectChannel);
  $('channels').append(el);
  stationButtons.set(ch.id, el);
}

function renderChannels() {
  const now = Date.now();
  for (const ch of channels) {
    const el = stationButtons.get(ch.id);
    const active = selected.id === ch.id;
    const saved = favorites.has(ch.id);
    el.hidden = onlyFavorites && !saved;
    el.setAttribute('aria-current', String(active));
    el.classList.toggle('is-saved', saved);
    el.classList.toggle('is-playing', active && (player.mode === 'frame' || !!player.playing));
    const subtitle = el.querySelector('.ch-show');
    const show = atTime(programs(ch), now);
    const text = show?.title || (guideState === 'loading' ? 'იტვირთება…' : 'პირდაპირი ეთერი');
    if (text !== subtitle.textContent) subtitle.textContent = text;
    el.title = ch.name + ' · ' + text;
  }
  $('empty').hidden = visibleChannels().length > 0;
  $('channels').hidden = !$('empty').hidden;
}

function renderGuide() {
  renderChannels();
  const now = Date.now();
  const data = programs();
  const items = preview(data, now);
  const key = JSON.stringify([selected.id, guideState, items, atTime(items, now)?.start]);
  if (key === visiblePreview) return;
  visiblePreview = key;
  if (panel.type === 'guide') panel.refresh(selected, data);
  const target = $('preview');
  const previous = target.contains(document.activeElement) ? document.activeElement.dataset.start : null;
  target.textContent = '';
  if (!items.some(s => s.end > now)) {
    target.append(emptyGuide(guideState === 'loading' ? 'პროგრამა იტვირთება…' : 'პროგრამა დროებით მიუწვდომელია.'));
  } else {
    for (const show of items) {
      const slot = showButton(show, now, item => panel.select(selected, programs(), item), true);
      target.append(slot);
    }
  }
  if (previous) (target.querySelector('[data-start="' + previous + '"]') || $('full-guide')).focus();
}

function playbackWindow(now) {
  const current = player.atLiveEdge ? now : player.position;
  const show = atTime(programs(), current);
  return {
    start: show?.start ?? (current - 30 * 60 * SECOND),
    end: show?.end ?? Math.max(now, current + SECOND), current, show,
  };
}

function renderTimeline() {
  if (player.frame || seekSelection) return;
  const now = Date.now();
  const { start, end, current, show } = playbackWindow(now);
  const live = player.atLiveEdge;
  const text = show?.title || selected.name;
  const timing = (show ? timeRange(show) : 'პირდაპირი ეთერი') +
    (live || player.delay < SECOND ? '' : '  ·  −' + hhmmss(player.delay));
  if ($('title').textContent !== text) $('title').textContent = text;
  if ($('playing-time').textContent !== timing) $('playing-time').textContent = timing;
  $('live').classList.toggle('replay', !live);
  const label = live ? 'პირდაპირი' : 'ეთერში დაბრუნება';
  if ($('live-label').textContent !== label) $('live-label').textContent = label;
  $('live').title = live ? 'პირდაპირი ეთერი' : 'პირდაპირ ეთერზე დაბრუნება';
  const ratio = clamp((current - start) / (end - start), 0, 1);
  const edge = clamp((now - start) / (end - start), 0, 1);
  const slider = $('seek');
  slider.value = String(Math.round(1000 * ratio));
  slider.setAttribute('aria-valuetext', clock(current, true));
  slider.style.setProperty('--played', (ratio * 100).toFixed(2) + '%');
  slider.style.setProperty('--edge', (edge * 100).toFixed(2) + '%');
  $('forward').setAttribute('aria-disabled', String(live));
}

function renderPlayer() {
  const focusWasHere = screen.contains(document.activeElement);
  screen.dataset.mode = player.mode;
  $('problem').hidden = player.mode !== 'error';
  $('loading').hidden = !player.buffering;
  $('embedded-actions').hidden = !player.frame;
  $('station').textContent = selected.name;
  setIcon($('play'), player.playing ? 'pause' : 'play', player.playing ? 'პაუზა' : 'ჩართვა');
  setIcon($('sound'), player.muted ? 'muted' : 'sound', player.muted ? 'ხმის ჩართვა' : 'ხმის გათიშვა');
  updateFavorite();
  renderChannels();
  renderTimeline();
  if (focusWasHere && (player.frame || player.mode === 'error')) focusPlayer();
  // Buffer updates, channel data and the video clock are not user activity.
  if (player.mode === 'error') wake();
}

function scrub() {
  const span = seekSelection || playbackWindow(Date.now());
  const desired = span.start + Number($('seek').value) * (span.end - span.start) / 1000;
  span.target = Math.min(desired, Date.now());
  seekSelection = span;
  const percent = 100 * (span.target - span.start) / (span.end - span.start);
  $('seek').value = String(Math.round(percent * 10));
  $('seek').style.setProperty('--played', percent + '%');
  showPosition(percent, span.target);
  wake();
}

function showPosition(percent, time) {
  const tip = $('position');
  tip.textContent = clock(time, true);
  tip.hidden = false;
  const margin = Math.min(50, 50 * tip.offsetWidth / $('seek').offsetWidth);
  tip.style.left = clamp(percent, margin, 100 - margin) + '%';
}

function hoverPosition(event) {
  if (seekSelection || player.frame || !event.clientX) return;
  const rect = $('seek').getBoundingClientRect();
  const { start, end } = playbackWindow(Date.now());
  const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
  const time = Math.min(start + ratio * (end - start), Date.now());
  showPosition(100 * (time - start) / (end - start), time);
}

function commitSeek() {
  if (!seekSelection) return;
  const { target } = seekSelection;
  seekSelection = null;
  $('position').hidden = true;
  seekTo(target);
}

function toggleSound() {
  player.toggleMute();
}

function showGuide() { panel.guide(selected, programs()); }
function settings() { panel.settings(selected, !player.frame, expandOnPlay); }

$('settings').onclick = settings;
$('all').onclick = $('show-all').onclick = () => filter(false);
$('favorites').onclick = () => filter(true);
$('guide').onclick = $('full-guide').onclick = showGuide;
$('favorite').onclick = $('embedded-favorite').onclick = toggleFavorite;
$('play').onclick = togglePlay;
$('sound').onclick = toggleSound;
$('live').onclick = $('embedded-live').onclick = $('retry').onclick = () => start(selected);
$('other').onclick = () => start(selected, null, true);
$('back').onclick = () => jump(-15);
$('forward').onclick = () => jump(15);
$('expand').onclick = $('embedded-expand').onclick = $('leave-frame').onclick = fullscreen;
$('seek').oninput = scrub;
$('seek').onchange = commitSeek;
$('seek').onblur = commitSeek;
$('seek').onmousemove = hoverPosition;
$('seek').onmouseleave = () => { if (!seekSelection) $('position').hidden = true; };
$('seek').onpointercancel = () => {
  seekSelection = null;
  $('position').hidden = true;
  renderTimeline();
  wake();
};
document.addEventListener('pointermove', pointerMoved, { passive: true });
document.addEventListener('mousemove', pointerMoved, { passive: true });
screen.addEventListener('pointerdown', () => {
  // Let the first click on a clear video reveal the controls without
  // invoking whatever was underneath the parked pointer.
  if (screen.classList.contains('quiet')) return;
  holding = true;
  clearTimeout(hideTimer);
}, { passive: true });
document.addEventListener('pointerup', endHold, { passive: true });
document.addEventListener('pointercancel', endHold, { passive: true });
window.addEventListener('blur', endHold);
screen.addEventListener('focusin', wake);
screen.addEventListener('click', event => {
  // An icon may be replaced during its button handler. Use the original path.
  if (event.composedPath().some(el => el.matches?.('button, input, iframe, #problem, #scrubber'))) return;
  if (screen.classList.contains('quiet') && player.mode !== 'idle') wake();
  else togglePlay();
});
function syncFullscreen() {
  if (expanded && !document.fullscreenElement && !document.webkitFullscreenElement) setExpanded(false);
}
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);
bindRemote({
  panel, player, wake, togglePlay, toggleSound, fullscreen, stepChannel, jump,
  expanded: () => expanded, focusPlayer, activeButton, showGuide,
  tuneNumber: n => start(channels[n - 1]),
});

function tick() {
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  if (minute !== currentMinute) {
    currentMinute = minute;
    $('clock').textContent = clock(now);
    $('date').textContent = dateText(now, true);
    renderGuide();
  }
  renderTimeline();
}

let lastFetch = 0;
async function getGuide() {
  const ctl = new AbortController();
  const timeout = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch('./guide.json', { cache: 'no-cache', signal: ctl.signal });
    if (!res.ok) throw new Error('Missing schedule');
    const data = await res.json();
    if (!data?.channels || !Number.isFinite(data.generated)) throw new Error('Bad schedule');
    listings = data.channels;
    lastFetch = Date.now();
    guideState = 'ready';
  } catch {
    guideState = 'offline';
  } finally {
    clearTimeout(timeout);
    renderGuide();
    renderTimeline();
  }
}

renderPlayer();
wake();
tick();
getGuide();
setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) getGuide(); }, 30 * 60000);
window.addEventListener('online', getGuide);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    tick();
    if (Date.now() - lastFetch > 15 * 60000) getGuide();
  }
});
