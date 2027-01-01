import { $ } from './ui.js';
import { clock, dayName } from './time.js';

// The same public MarTV page has a video-only landscape layout and a
// larger layout with the interactive programme list and time picker.
// Resize the viewport, never reload the player to change views.
export class FrameView {
  constructor(onChange) {
    this.onChange = onChange;
    this.picture = $('picture');
    this.archive = false;
    $('frame-archive').onclick = () => this.showArchive();
    $('archive-done').onclick = () => this.closeArchive();
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.fit());
      this.observer.observe(this.picture);
    }
    window.addEventListener('resize', () => this.fit());
  }

  sync(player, show) {
    if (this.frame === player.frame) return;
    this.frame = player.frame;
    this.channel = player.channel;
    this.closeArchive(false);
    if (!this.frame) return;
    if (player.source.at !== null) this.showArchive(player.source.at, show);
    else this.fit();
  }

  fit() {
    if (!this.frame) return;
    const width = this.archive ? 1152 : 960;
    const height = this.archive ? 720 : 540;
    const box = this.picture.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const size = Math.min(box.width / width, box.height / height);
    Object.assign(this.frame.style, {
      width: width + 'px', height: height + 'px',
      transform: 'translate(-50%, -50%) scale(' + size + ')',
    });
  }

  showArchive(time, show) {
    if (!this.frame) return;
    this.archive = true;
    document.body.classList.add('archive-view');
    $('archive-head').hidden = false;
    $('archive-selection').textContent = time == null ? this.channel.name + ' · არქივი' :
      dayName(time, Date.now()) + ' · ' + clock(time) + '  ' + (show?.title || this.channel.name);
    $('archive-hint').textContent = 'აირჩიე გადაცემა ან მიუთითე დრო „ისტორიაში“.';
    this.fit();
    $('archive-done').focus({ preventScroll: true });
    this.onChange();
  }

  closeArchive(restore = true) {
    if (!this.archive) return;
    this.archive = false;
    document.body.classList.remove('archive-view');
    $('archive-head').hidden = true;
    this.fit();
    if (restore && this.frame) $('frame-archive').focus({ preventScroll: true });
    this.onChange();
  }
}
