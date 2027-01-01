import Hls from 'hls.js/light';
import { sourceFor } from './source.js';
import { HOUR, SECOND } from './time.js';

export class Player {
  constructor(host, changed, notify) {
    this.host = host;
    this.changed = changed;
    this.notify = notify;
    this.muted = false;
    this.mode = 'idle';
    this.replay = false;
  }

  reset() {
    clearTimeout(this.watchdog);
    const video = this.video;
    this.video = null;
    if (this.hls) this.hls.destroy();
    this.hls = null;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    this.host.textContent = '';
    this.frame = null;
    this.buffering = false;
    this.source = null;
    this.replay = false;
    this.mode = 'idle';
  }

  get playing() {
    return this.video && !this.video.paused && !this.video.ended;
  }

  get position() {
    if (this.video?.readyState >= 1) {
      const pdt = this.hls?.playingDate?.getTime();
      if (Number.isFinite(pdt)) return pdt;
      if (this.source?.from) return this.source.from + this.video.currentTime * SECOND;
      const range = this.video.seekable;
      if (range.length) return Date.now() - (range.end(range.length - 1) - this.video.currentTime) * SECOND;
    }
    return this.source?.at ?? Date.now();
  }

  get atLiveEdge() {
    if (!this.video) return !this.replay;
    if (this.source?.type === 'part') return false;
    if (!this.playing && this.mode === 'watching') return false;
    // A live encoder can run a few segments behind the wall clock. Its normal
    // delay isn't a viewer-initiated rewind.
    if (!this.replay) return true;
    const edge = this.hls?.liveSyncPosition;
    return Number.isFinite(edge) && this.video.readyState > 0 && this.video.currentTime >= edge - 7;
  }

  get delay() {
    const edge = this.hls?.liveSyncPosition;
    if (this.source?.type === 'event' && Number.isFinite(edge) && this.video?.readyState) {
      return Math.max(0, edge - this.video.currentTime) * SECOND;
    }
    return Math.max(0, Date.now() - this.position);
  }

  toggleMute() {
    if (this.frame) {
      this.notify('ხმა შეცვალე ვიდეოს ზედა მარჯვენა კუთხეში');
      return;
    }
    this.muted = !this.muted;
    if (this.video) this.video.muted = this.muted;
    this.changed();
  }

  tune(channel, from = null, useEmbed = false, plain = false) {
    this.reset();
    this.channel = channel;
    if (navigator.onLine === false) {
      this.mode = 'error';
      this.changed();
      return;
    }
    const mse = Hls.isSupported();
    const source = sourceFor(channel, from, Date.now(), useEmbed, mse && !plain);
    this.source = source;
    this.replay = source.at !== null;

    if (source.type === 'frame') {
      this.mode = 'frame';
      const frame = this.frame = document.createElement('iframe');
      frame.title = channel.name + ' · MarTV';
      // Keep our controls and inactivity handling in the fullscreen document.
      // A nested fullscreen player would be outside the site's layout.
      frame.allow = "autoplay; picture-in-picture; fullscreen 'none'";
      frame.src = source.url;
      this.host.append(frame);
      this.changed();
      return;
    }

    this.mode = 'loading';
    this.buffering = true;
    const video = this.video = document.createElement('video');
    video.controls = false;
    video.playsInline = true;
    video.setAttribute('webkit-playsinline', '');
    video.muted = this.muted;
    video.setAttribute('aria-label', channel.name);
    this.host.append(video);
    const stillCurrent = () => this.video === video;
    const fail = () => {
      if (!stillCurrent()) return;
      const current = this.atLiveEdge ? null : this.position;
      // Try the ordinary live playlist if the archive is unavailable, then
      // the station's public embed. No retry loop on unsupported decoders.
      if (current == null && source.type === 'event') {
        this.tune(channel, null, false, true);
      } else if (navigator.onLine && channel.mar) {
        this.tune(channel, current, true);
      } else {
        this.reset();
        this.mode = 'error';
        this.changed();
      }
    };
    const waitForMedia = () => {
      if (!stillCurrent()) return;
      this.buffering = true;
      clearTimeout(this.watchdog);
      this.watchdog = setTimeout(fail, 16000);
      this.changed();
    };
    const ready = () => {
      if (!stillCurrent()) return;
      clearTimeout(this.watchdog);
      this.mode = 'watching';
      this.buffering = false;
      this.changed();
    };
    video.addEventListener('playing', ready);
    video.addEventListener('waiting', waitForMedia);
    video.addEventListener('pause', () => {
      if (stillCurrent() && !video.ended) {
        this.replay = true;
        ready();
      }
    });
    video.addEventListener('volumechange', () => {
      if (!stillCurrent()) return;
      this.muted = video.muted;
      this.changed();
    });
    video.addEventListener('ended', () => {
      if (!stillCurrent()) return;
      const next = source.type === 'part' ? source.from + 2 * HOUR : null;
      this.tune(channel, next);
    });
    waitForMedia();
    if (mse) {
      const hls = this.hls = new Hls({
        startPosition: source.at === null ? -1 : 0,
        maxBufferLength: 24, maxMaxBufferLength: 45, backBufferLength: 45,
        liveSyncDurationCount: 2, capLevelToPlayerSize: true,
        lowLatencyMode: false, enableWorker: true,
      });
      let recovered = false;
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!stillCurrent() || !data.fatal) return;
        if (!recovered && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          recovered = true;
          hls.recoverMediaError();
          waitForMedia();
        } else fail();
      });
      hls.attachMedia(video);
      hls.loadSource(source.url);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.addEventListener('error', fail);
      video.src = source.url;
    } else {
      fail();
      return;
    }
    this.resume();
  }

  resume() {
    const video = this.video;
    if (!video) return;
    const promise = video.play();
    promise?.catch(error => {
      if (this.video !== video || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        clearTimeout(this.watchdog);
        this.buffering = false;
        this.mode = 'watching';
        this.changed();
        this.notify('ჩასართავად დააჭირე ▶');
      }
    });
  }

  toggle() {
    if (!this.video) return;
    if (this.video.paused) this.resume();
    else this.video.pause();
  }

  seek(target) {
    if (!this.channel) return;
    const now = Date.now();
    const video = this.video;
    const src = this.source;
    if (this.frame) {
      this.notify('გადახვევისთვის გამოიყენე ღილაკები ვიდეოს ქვემოთ');
      return;
    }
    if (target >= now - 12 * SECOND) {
      if (this.atLiveEdge && this.playing) return;
      this.tune(this.channel);
      return;
    }
    if (video?.readyState && this.hls && src.type !== 'live') {
      const seconds = video.currentTime + (target - this.position) / SECOND;
      const last = src.type === 'part' ? video.duration : this.hls.liveSyncPosition;
      if (seconds >= 0 && Number.isFinite(last) && (seconds <= last || src.type === 'event')) {
        this.replay = seconds < last - 7;
        video.currentTime = Math.min(seconds, last);
        this.resume();
        this.changed();
        return;
      }
    }
    this.tune(this.channel, target);
  }
}
