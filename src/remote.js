import { $ } from './ui.js';

// The TV browser may send a named key, a legacy keyCode, or ordinary mouse
// events. Never intercept a pointer click or synthesize a click on hover.
const legacy = {
  13: 'Enter', 27: 'Escape', 8: 'Backspace', 32: ' ',
  37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown',
  10009: 'Back', 427: 'ChannelUp', 428: 'ChannelDown',
  415: 'MediaPlay', 19: 'MediaPause', 10252: 'MediaPlayPause',
  412: 'MediaRewind', 417: 'MediaFastForward',
};
const focusable = 'button:not([disabled]), a[href], input:not([disabled]), iframe';
const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
const targets = area => Array.from(area.querySelectorAll(focusable)).filter(visible);
const active = area => area.querySelector('[aria-pressed="true"]');
const backKeys = ['Back', 'BrowserBack', 'GoBack', 'Escape', 'Backspace', 'XF86Back'];

function focus(el) {
  if (!visible(el)) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function neighbor(el, list, change, wrap = false) {
  const i = list.indexOf(el) + change;
  return wrap ? list[(i + list.length) % list.length] : list[i];
}

function panelNavigation(panel, key, el, dx, dy, shift) {
  if (backKeys.includes(key)) { panel.close(); return true; }
  const list = targets($('panel'));
  if (key === 'Tab') { focus(neighbor(el, list, shift ? -1 : 1, true)); return true; }
  if (!dx && !dy) return false;
  const tabs = list.filter(item => item.classList.contains('day'));
  const rows = list.filter(item => item.classList.contains('row'));
  if (tabs.includes(el)) {
    if (dx) focus(neighbor(el, tabs, dx));
    else focus(dy === -1 ? $('close') : (rows.find(item => item.classList.contains('now')) || rows[0] || list[list.length - 1]));
  } else if (rows.includes(el)) {
    if (dx < 0) focus(tabs.find(tab => tab.getAttribute('aria-pressed') === 'true'));
    else if (dx > 0) focus($('close'));
    else focus(neighbor(el, rows, dy) || (dy < 0 ? active(panel.content) : list[list.length - 1]));
  } else {
    focus(neighbor(el, list, dx || dy, true));
  }
  return true;
}

export function bindRemote(api) {
  const screen = $('screen');
  function station() {
    return visible(api.activeButton()) ? api.activeButton() : targets($('channels'))[0] || $('show-all');
  }
  const preview = () => $('preview').querySelector('.now') || targets($('preview'))[0] || $('full-guide');
  document.addEventListener('mousemove', () => document.body.classList.remove('keys'), { passive: true });
  document.addEventListener('pointerdown', () => document.body.classList.remove('keys'), { passive: true });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    const key = legacy[e.keyCode] || e.key || '';
    const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
    const el = document.activeElement;
    const back = backKeys.includes(key);
    const ok = ['Enter', 'Select', 'OK', 'Accept'].includes(key);
    const { player, panel } = api;
    document.body.classList.add('keys');
    if (panel.opened) {
      if (panelNavigation(panel, key, el, dx, dy, e.shiftKey)) e.preventDefault();
      else if (ok && key !== 'Enter') { e.preventDefault(); el.click(); }
      return;
    }
    if (api.frameView.archive) {
      if (back || (ok && el === $('archive-done'))) {
        e.preventDefault();
        api.frameView.closeArchive();
      } else if (dy || dx || key === 'Tab') {
        e.preventDefault();
        player.frame.focus();
      }
      return;
    }
    if (key === 'Tab') api.wake();
    if (key === 'Tab' && api.expanded()) {
      e.preventDefault();
      focus(neighbor(el, targets(screen), e.shiftKey ? -1 : 1, true));
      return;
    }
    if (back && !api.expanded() && (el === document.body || el.closest('aside'))) return;
    if (!dx && !dy && !ok && !back && ![' ', 'MediaPlayPause', 'MediaPlay', 'MediaPause',
        'MediaRewind', 'MediaFastForward', 'ChannelUp', 'ChannelDown', 'PageUp', 'PageDown',
        'f', 'F', 'm', 'M', 'g', 'G'].includes(key) && !/^[1-8]$/.test(key)) return;
    e.preventDefault();
    if (e.repeat && (ok || back || key === ' ')) return;
    api.wake();
    if (back) {
      if (api.expanded()) api.fullscreen();
      else focus(station());
    } else if (key === ' ' || key === 'MediaPlayPause') api.togglePlay();
    else if (key === 'MediaPlay') { if (!player.playing) api.togglePlay(); }
    else if (key === 'MediaPause') { if (player.playing) api.togglePlay(); }
    else if (key === 'MediaRewind' || key === 'MediaFastForward') api.jump(key === 'MediaRewind' ? -15 : 15);
    else if (['ChannelUp', 'PageUp', 'ChannelDown', 'PageDown'].includes(key)) api.stepChannel(key.endsWith('Up') ? 1 : -1);
    else if (/^[1-8]$/.test(key)) api.tuneNumber(Number(key));
    else if (key.toLowerCase() === 'f') api.fullscreen();
    else if (key.toLowerCase() === 'm') api.toggleSound();
    else if (key.toLowerCase() === 'g' && !api.expanded()) api.showGuide();
    else if (api.expanded()) {
      if (ok && el.closest('#frame-tools')) el.click();
      else if (dx && player.frame) {
        if (el === $('frame-size') && dx > 0) focus($('frame-archive'));
        else if (el === $('frame-archive') && dx < 0) focus($('frame-size'));
        else player.frame.focus();
      }
      else if (dx) api.jump(dx * 15);
      else if (dy) api.stepChannel(dy);
      else if (ok && player.mode === 'error') $('retry').click();
      else if (ok) api.togglePlay();
    } else if (ok) {
      if (el === document.body) api.togglePlay();
      else if (el === $('seek')) api.togglePlay();
      else el.click();
    } else if (el === document.body || el.closest('aside')) {
      const row = el === document.body ? station() : el;
      if (dx > 0) api.focusPlayer();
      else if (dy) focus(neighbor(row, targets($('channels')), dy) || (dy < 0 ? active($('menu')) : row));
      else focus(row);
    } else if (el.closest('.top')) {
      if (dx) focus(neighbor(el, targets(document.querySelector('.top')), dx, true));
      if (dy > 0) focus(station());
    } else if (el.closest('#preview')) {
      if (dx) focus(neighbor(el, targets($('preview')), dx) || (dx < 0 ? station() : $('full-guide')));
      if (dy < 0) focus($('full-guide'));
    } else if (el.closest('.section-head')) {
      if (dx) focus(neighbor(el, targets(document.querySelector('.section-head')), dx) || (dx < 0 ? station() : el));
      if (dy < 0) {
        if (player.frame) player.frame.focus();
        else api.focusPlayer();
      }
      if (dy > 0) focus(preview());
    } else if (screen.contains(el)) {
      if (dx) {
        if ([ $('play'), $('seek') ].includes(el)) api.jump(dx * 15);
        else if (el.closest('#screen-top')) focus(neighbor(el, targets($('screen-top')), dx) || (dx < 0 ? station() : $('settings')));
        else if (el.closest('#problem')) focus(neighbor(el, targets($('problem')), dx) || station());
        else if (el.closest('.caption')) focus(neighbor(el, targets(document.querySelector('.caption')), dx) || (dx < 0 ? station() : el));
        else focus(neighbor(el, targets($('transport')), dx) || (dx < 0 ? station() : $('expand')));
      } else if (dy < 0) {
        if (el.closest('#screen-top')) focus(active($('menu')));
        else if (el === $('seek')) focus($('sound'));
        else if (el.closest('.caption')) api.focusPlayer();
        else focus($('live'));
      } else if (dy > 0) {
        if (el.closest('#screen-top')) api.focusPlayer();
        else if (el === $('seek')) focus(preview());
        else if (el.closest('.caption')) focus($('seek'));
        else focus($('sound'));
      }
    }
  });
}
