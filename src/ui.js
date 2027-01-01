import { icon } from './icons.js';
import { dateText, dayName, entriesForDay, midnight, statusAt, timeRange, DAY } from './time.js';
import { guidePage } from './channels.js';

export const $ = id => document.getElementById(id);
export function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}
export function button(className, label, onClick) {
  const el = node('button', className, label);
  el.onclick = onClick;
  return el;
}
export function setIcon(el, name, label) {
  if (el.dataset.icon !== name) {
    el.innerHTML = icon(name);
    el.dataset.icon = name;
  }
  el.setAttribute('aria-label', label);
  el.title = label;
}
export function storageGet(key, fallback) {
  try { return JSON.parse(localStorage.getItem('eteri.' + key)) ?? fallback; }
  catch { return fallback; }
}
export function storageSet(key, value) {
  try { localStorage.setItem('eteri.' + key, JSON.stringify(value)); }
  catch { /* Private browsing and TVs with storage disabled. */ }
}

export function logo(channel) {
  const mark = node('span', 'mark mark-' + channel.id);
  const image = node('img');
  image.alt = '';
  image.src = './logos/' + channel.id + '.png';
  image.onerror = () => { mark.textContent = channel.name.slice(0, 2); };
  mark.append(image);
  return mark;
}

export function makeChannel(ch, i, onSelect) {
  const item = button('channel', null, () => onSelect(ch));
  item.id = 'ch-' + ch.id;
  const text = node('span', 'ch-text');
  text.append(node('strong', '', ch.name), node('span', 'ch-show'));
  const bars = node('span', 'bars');
  bars.setAttribute('aria-hidden', 'true');
  bars.append(node('i'), node('i'), node('i'), node('i'));
  const saved = node('span', 'saved');
  saved.innerHTML = icon('heart');
  item.append(node('span', 'number', String(i + 1).padStart(2, '0')), logo(ch), text, bars, saved);
  return item;
}

function link(href, title) {
  const el = node('a', 'source-link', title);
  el.href = href;
  el.target = '_blank';
  el.rel = 'noopener noreferrer';
  el.insertAdjacentHTML('beforeend', icon('external'));
  return el;
}

const labels = { past: 'გასული', now: 'ახლა', future: 'შემდეგ' };

export function showButton(show, now, onSelect, small = false, direct = true) {
  const state = statusAt(show, now);
  const el = button((small ? 'slot' : 'row') + ' ' + state, null, () => onSelect(show));
  el.dataset.start = show.start;
  const title = node('strong', '', show.title);
  const time = node('time', '', timeRange(show));
  const badge = node('span', 'state', labels[state]);
  if (state === 'now') badge.prepend(node('i'));
  if (small) {
    const meta = node('span', 'meta');
    meta.append(badge, time);
    el.append(meta, title);
  } else {
    el.append(time, title);
    if (state === 'now') el.append(badge);
    else el.insertAdjacentHTML('beforeend', icon(state === 'past' ? 'play' : 'clock'));
  }
  const action = state === 'future' ? 'გადაცემის შესახებ' :
    direct ? 'დაწყებიდან ყურება' : 'არქივში მოძებნა';
  el.setAttribute('aria-label', [time.textContent, show.title, action].join(' · '));
  el.title = show.title + ' · ' + action;
  return el;
}

export function emptyGuide(text) {
  const box = node('div', 'empty-guide');
  box.append(node('span', '', text), link(guidePage, 'მაგთის პროგრამა'));
  return box;
}

export class Panel {
  constructor(onPlay, onSource, onToggle, onClose) {
    this.onPlay = onPlay;
    this.onSource = onSource;
    this.onToggle = onToggle;
    this.onClose = onClose;
    this.overlay = $('overlay');
    this.content = $('panel-content');
    $('close').onclick = () => this.close();
    this.overlay.addEventListener('click', e => { if (e.target === this.overlay) this.close(); });
  }

  get opened() { return !this.overlay.hidden; }

  open(type, title) {
    if (!this.opened) this.restore = document.activeElement;
    this.type = type;
    this.overlay.hidden = false;
    this.overlay.dataset.type = type;
    document.querySelector('.app').setAttribute('inert', '');
    $('panel-title').textContent = title;
    this.content.textContent = '';
    $('close').focus({ preventScroll: true });
  }

  close() {
    if (!this.opened) return;
    this.overlay.hidden = true;
    this.type = null;
    this.content.textContent = '';
    document.querySelector('.app').removeAttribute('inert');
    if (this.restore?.isConnected) this.restore.focus({ preventScroll: true });
    this.onClose();
  }

  refresh(channel, shows) {
    const el = document.activeElement;
    const oldScroll = this.content.querySelector('.shows')?.scrollTop;
    const key = el?.dataset?.start;
    const day = el?.dataset?.day;
    this.guide(channel, shows, this.day, key ? Number(key) : null);
    const list = this.content.querySelector('.shows');
    if (list && oldScroll != null) list.scrollTop = oldScroll;
    if (day) this.content.querySelector('[data-day="' + day + '"]')?.focus({ preventScroll: true });
    if (el === $('close')) $('close').focus({ preventScroll: true });
  }

  guide(channel, shows, selected = Date.now(), start = null) {
    const now = Date.now();
    this.open('guide', channel.name + ' · პროგრამა');
    this.day = midnight(selected);
    const dates = node('div', 'days');
    const list = node('div', 'shows');
    const today = midnight(now);
    const available = new Set(shows.map(show => midnight(show.start)));
    const days = Array.from(new Set([...available, today])).sort((a, b) => a - b)
      .filter(ms => ms >= today - DAY && ms <= today + 3 * DAY);
    if (!days.includes(this.day)) this.day = today;
    for (const day of days) {
      const tab = button('day', dayName(day, now), () => this.guide(channel, shows, day));
      tab.setAttribute('aria-pressed', String(this.day === day));
      tab.title = dateText(day, true);
      tab.dataset.day = day;
      dates.append(tab);
    }
    this.content.append(dates, list);
    const entries = entriesForDay(shows, this.day);
    let target;
    for (const show of entries) {
      const row = showButton(show, now, item => this.select(channel, shows, item, true), false, !!channel.archive);
      if (start ? show.start === start : statusAt(show, now) === 'now') target = row;
      list.append(row);
    }
    if (!entries.length) list.append(emptyGuide('ამ დღისთვის განრიგი ჯერ არ გამოქვეყნებულა.'));
    const info = node('div', 'footnote');
    info.append(node('span', '', 'თბილისის დრო'), link(guidePage, 'წყარო · მაგთი'));
    this.content.append(info);
    const focus = target || (this.day < today ? list.lastElementChild : list.firstElementChild);
    const selectedTab = dates.querySelector('[aria-pressed="true"]');
    (focus?.matches('button') ? focus : selectedTab).focus({ preventScroll: true });
    if (focus) list.scrollTop = focus.offsetTop - (list.clientHeight - focus.offsetHeight) / 2;
    selectedTab.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  select(channel, shows, item, inPanel = false) {
    const now = Date.now();
    if (item.start <= now) {
      this.close();
      this.onPlay(item.start);
      return;
    }
    const day = this.day;
    this.open('details', channel.name);
    const box = node('div', 'details');
    box.append(node('p', 'accent', dateText(item.start, true) + ' · ' + timeRange(item)),
      node('h3', '', item.title), node('p', '', 'გადაცემა ჯერ არ დაწყებულა.'));
    const back = button('soft', 'პროგრამის ნახვა', () =>
      this.guide(channel, shows, inPanel ? day : item.start, item.start));
    box.append(back);
    this.content.append(box);
    back.focus();
  }

  settings(channel, hasVideo, autoFullscreen) {
    this.open('settings', 'პარამეტრები');
    const box = node('div', 'settings-body');
    const expand = button('option', 'ჩართვა სრულ ეკრანზე', () => {
      const value = this.onToggle();
      expand.setAttribute('aria-pressed', String(value));
    });
    expand.setAttribute('aria-pressed', String(autoFullscreen));
    expand.append(node('span', 'switch'));
    box.append(expand);
    if (channel.stream && channel.mar) {
      const alternate = button('option', hasVideo ? 'MarTV პლეერი' : 'საიტის პლეერი', () => {
        this.close();
        this.onSource(hasVideo);
      });
      alternate.insertAdjacentHTML('beforeend', icon('right'));
      box.append(alternate);
    }
    box.append(node('h3', '', 'პულტით მართვა'));
    for (const [keys, text] of [['↑ ↓', 'არხის არჩევა'], ['OK', 'ჩართვა ან პაუზა'],
      ['← →', 'პლეერში 15 წამით გადახვევა'], ['↩', 'უკან დაბრუნება']]) {
      const line = node('div', 'hint');
      line.append(node('kbd', '', keys), node('span', '', text));
      box.append(line);
    }
    box.append(node('p', 'help', 'MarTV-ზე ხმა და გადახვევა ვიდეოზევე იმართება. არქივის გასახსნელად დააჭირე საათის ნიშანს. ჩანაწერის არჩევის შემდეგ დააჭირე „ვიდეოზე დაბრუნებას“.'),
      link(channel.source, channel.name + ' · წყაროს გახსნა'));
    this.content.append(box);
    expand.focus();
  }
}
