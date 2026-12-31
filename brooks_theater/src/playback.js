import { clamp, titleFromFileName, fmtTime } from './util.js';
import { CueTrack, parseSubtitleFile, extractMkvSubtitles, pickTrack } from './subs.js';

const EMPTY = { movie: null, playing: false, pos: 0, ref: 0, lights: true, volume: 0.8, rev: 0 };

function movieKey(m) {
  return m ? [m.kind, m.path || '', m.name || '', m.size || 0, m.loadId || 0].join('|') : '';
}

function mediaUrl(path) {
  return '/media/' + String(path).split('/').map(encodeURIComponent).join('/');
}

// Owns the <video> element. In solo mode the video is the source of truth; on the LAN the
// server's state is, and every client keeps its video within a fraction of a second of it.
export class Playback {
  constructor({ video, net, audio, ui, subsEl }) {
    this.video = video;
    this.net = net;
    this.audio = audio;
    this.ui = ui;
    this.subsEl = subsEl;
    this.lan = false;
    this.state = { ...EMPTY };
    this.loadedKey = '';
    this.localFile = null;
    this.localUrl = null;
    this.waitingForFile = null;
    this.localOverride = '';
    this.listeners = [];
    this.lastSeekAt = 0;
    this.subsOn = false;
    this.cues = null;
    this.subsFor = '';
    this.subsBusy = false;
    this.library = [];
    this._lastSub = null;

    video.addEventListener('loadedmetadata', () => {
      const m = this.state.movie;
      if (this.lan && m && isFinite(video.duration) && !m.duration) this.net.send('cmd', { action: 'meta', duration: video.duration });
      this._sync(true);
      this._changed();
    });
    video.addEventListener('ended', () => {
      if (this.lan) this.net.send('cmd', { action: 'ended' });
      else { this.state.playing = false; this.state.pos = video.duration || 0; this.state.lights = true; }
      this._changed();
    });
    // Like a real theater, the house lights go down when the movie starts (the server does this on the LAN).
    video.addEventListener('play', () => { if (!this.lan && this.state.movie) this.state.lights = false; });
    for (const ev of ['play', 'pause', 'seeked', 'durationchange']) video.addEventListener(ev, () => this._changed());
    video.addEventListener('error', () => {
      if (!this.state.movie) return;
      const code = video.error ? video.error.code : 0;
      const why = code === 4
        ? 'This browser cannot play this file\'s format. Convert it to H.264 MP4 with AAC audio (see convert-for-cinema.bat).'
        : code === 2 ? 'The movie stopped loading (network error).' : 'The movie could not be played.';
      this.ui.toast(why, 9000);
    });
    setInterval(() => this._tick(), 250);
  }

  onChange(fn) { this.listeners.push(fn); }
  _changed() { for (const fn of this.listeners) fn(this); }

  get movie() { return this.state.movie; }
  get playing() { return this.lan ? this.state.playing : !!this.state.movie && !this.video.paused; }
  get title() { return this.state.movie ? this.state.movie.title : ''; }

  duration() {
    const d = this.video.duration;
    if (isFinite(d) && d > 0) return d;
    return (this.state.movie && this.state.movie.duration) || 0;
  }

  target() {
    const s = this.state;
    if (!s.playing) return s.pos;
    return s.pos + Math.max(0, this.net.now() - s.ref) / 1000;
  }

  time() {
    if (!this.state.movie) return 0;
    return this.lan && this.video.readyState < 1 ? this.target() : this.video.currentTime;
  }

  // ---------- actions ----------
  // forCurrent: the file is this person's copy of the movie someone else already loaded.
  chooseLocal(file, forCurrent = false) {
    if (!file) return;
    this.audio.ensure();
    if (this.localUrl) URL.revokeObjectURL(this.localUrl);
    this.localFile = file;
    this.localUrl = URL.createObjectURL(file);
    const movie = { kind: 'local', name: file.name, size: file.size, title: titleFromFileName(file.name) };
    if (forCurrent && this.lan && this.state.movie && this.state.movie.kind === 'local') {
      const m = this.state.movie;
      if (m.name !== file.name || m.size !== file.size) this.ui.toast('That is not the exact same file, but it will still play in sync.', 6000);
      this.localOverride = movieKey(m);
      this.loadedKey = '';
      this._apply();
      return;
    }
    if (this.lan) this.net.send('cmd', { action: 'load', movie });
    else {
      this.state = { ...this.state, movie: { ...movie, loadId: Date.now() }, playing: false, pos: 0 };
      this._apply();
    }
  }

  chooseLibrary(item) {
    this.audio.ensure();
    this.net.send('cmd', { action: 'load', movie: { kind: 'library', path: item.path, name: item.name, size: item.size, title: item.title, subs: item.subs || [] } });
  }

  play() {
    if (!this.state.movie) { this.ui.toast('Choose a movie first.'); return; }
    this.audio.ensure();
    if (this.lan) this.net.send('cmd', { action: 'play', pos: this.time() });
    else this.video.play().catch((e) => this.ui.toast('Playback did not start: ' + e.message));
  }

  pause() {
    if (this.lan) this.net.send('cmd', { action: 'pause', pos: this.time() });
    else this.video.pause();
  }

  toggle() { if (this.playing) this.pause(); else this.play(); }

  seekTo(t) {
    if (!this.state.movie) return;
    const d = this.duration();
    t = clamp(t, 0, d ? d - 0.25 : t);
    if (this.lan) this.net.send('cmd', { action: 'seek', pos: t });
    else this.video.currentTime = t;
  }

  seekBy(d) { this.seekTo(this.time() + d); }

  // Projector "Stop": back to the start, paused, movie stays loaded, house lights up.
  stop() {
    if (!this.state.movie) return;
    if (this.lan) this.net.send('cmd', { action: 'stop' });
    else { this.video.pause(); this.video.currentTime = 0; this.state.lights = true; this._changed(); }
  }

  // Control bar "Reset": unload the movie and clear the screen.
  reset() {
    if (this.lan) this.net.send('cmd', { action: 'reset' });
    else {
      this.state = { ...this.state, movie: null, playing: false, pos: 0, lights: true };
      this._apply();
    }
  }

  setLights(on) {
    if (this.lan) this.net.send('cmd', { action: 'lights', on: !!on });
    else { this.state.lights = !!on; this._changed(); }
  }

  toggleLights() { this.setLights(!this.state.lights); }

  setHouseVolume(v) {
    v = clamp(v, 0, 1);
    if (this.lan) this.net.send('cmd', { action: 'volume', v });
    else { this.state.volume = v; this.audio.setVolumes(null, v); this._changed(); }
  }

  // ---------- network ----------
  applyRemote(state) {
    const prevVol = this.state.volume;
    this.state = { ...EMPTY, ...state };
    if (prevVol !== this.state.volume) this.audio.setVolumes(null, this.state.volume);
    this._apply();
  }

  _apply() {
    const m = this.state.movie;
    const key = movieKey(m);
    if (key !== this.loadedKey) {
      this.loadedKey = key;
      this.cues = null;
      this.subsFor = '';
      this._setSubText(null);
      this.audio.newSource();
      const wasWaiting = !!this.waitingForFile;
      this.waitingForFile = null;
      if (!m) {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
      } else if (m.kind === 'library') {
        this.video.src = mediaUrl(m.path);
        this.video.load();
      } else if (this.localFile && (!this.lan || this._mine(m) || this.localOverride === key)) {
        this.video.src = this.localUrl;
        this.video.load();
      } else {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
        this.waitingForFile = { name: m.name, size: m.size };
      }
      if (this.waitingForFile) this.ui.askForFile(m);
      else if (wasWaiting) this.ui.askForFile(null);
      if (this.subsOn) this._loadSubs();
    }
    this._sync(true);
    this._changed();
  }

  _mine(m) {
    return this.localFile && this.localFile.name === m.name && this.localFile.size === m.size;
  }

  _sync(force) {
    const v = this.video;
    if (!this.lan || !this.state.movie || !v.currentSrc || v.readyState < 1) return;
    const target = this.target();
    const drift = v.currentTime - target;
    const now = performance.now();
    if (this.state.playing) {
      if (Math.abs(drift) > 0.75 && (force || now - this.lastSeekAt > 2500) && v.readyState >= 1) {
        v.currentTime = target + (v.paused ? 0 : 0.15);
        this.lastSeekAt = now;
        v.playbackRate = 1;
      } else {
        const ad = Math.abs(drift);
        if (ad > 0.08 || (v.playbackRate !== 1 && ad > 0.02)) v.playbackRate = clamp(1 - drift * 0.5, 0.95, 1.05);
        else if (v.playbackRate !== 1) v.playbackRate = 1;
      }
      if (v.paused && !v.ended) v.play().catch(() => this.ui.needsGesture());
    } else {
      if (!v.paused) v.pause();
      if (v.playbackRate !== 1) v.playbackRate = 1;
      if (Math.abs(drift) > 0.25) v.currentTime = target;
    }
  }

  _tick() {
    this._sync(false);
    if (this.subsOn && this.cues) this._setSubText(this.cues.at(this.video.currentTime));
    this._changed();
  }

  // ---------- subtitles (personal, not shared) ----------
  async toggleSubs() {
    this.subsOn = !this.subsOn;
    if (!this.subsOn) { this._setSubText(null); this.ui.toast('Subtitles off'); return this.subsOn; }
    if (!this.state.movie) { this.ui.toast('Subtitles on. Load a movie, or press +SRT to add a subtitle file.'); return this.subsOn; }
    await this._loadSubs();
    return this.subsOn;
  }

  setSubtitleFile(name, text) {
    const cues = parseSubtitleFile(name, text);
    if (!cues.length) { this.ui.toast('No subtitles found in ' + name); return; }
    this.cues = new CueTrack(cues);
    this.subsFor = this.loadedKey;
    this.subsOn = true;
    this.ui.toast(`Subtitles loaded (${cues.length} lines)`);
    this._changed();
  }

  async _loadSubs() {
    const m = this.state.movie;
    if (!m || this.subsBusy || (this.cues && this.subsFor === this.loadedKey)) {
      if (this.cues) this.ui.toast('Subtitles on');
      return;
    }
    const key = this.loadedKey;
    this.subsBusy = true;
    try {
      if (m.kind === 'library' && m.subs && m.subs.length) {
        const pick = m.subs.find((s) => /\b(en|eng|english)\b/i.test(s)) || m.subs[0];
        const r = await fetch(mediaUrl(pick));
        const text = await r.text();
        if (key === this.loadedKey) this.setSubtitleFile(pick, text);
      } else if (m.kind === 'local' && this.localFile && !this.waitingForFile && /\.(mkv|webm)$/i.test(this.localFile.name)) {
        this.ui.toast('Reading subtitles from the movie file…', 4000);
        const tracks = await extractMkvSubtitles(this.localFile, (p) => this.ui.toast(`Reading subtitles… ${Math.round(p * 100)}%`, 2500));
        if (key !== this.loadedKey) return;
        const t = pickTrack(tracks);
        if (t) {
          this.cues = new CueTrack(t.cues);
          this.subsFor = key;
          this.ui.toast(`Subtitles on (${t.name || t.lang || 'track ' + t.number}, ${t.cues.length} lines)`);
        } else if (tracks.length) this.ui.toast('This file only has picture-based subtitles, which cannot be shown. Press +SRT to add a .srt file.', 8000);
        else this.ui.toast('No subtitles inside this file. Press +SRT to add a subtitle file.', 6000);
      } else {
        this.ui.toast('Subtitles on. Press +SRT to pick a subtitle file for this movie.', 6000);
      }
    } catch (err) {
      this.ui.toast('Could not read subtitles: ' + err.message, 6000);
    } finally {
      this.subsBusy = false;
      this._changed();
    }
  }

  _setSubText(text) {
    if (text === this._lastSub) return;
    this._lastSub = text;
    this.subsEl.textContent = text || '';
    this.subsEl.style.display = text ? 'block' : 'none';
  }

  status() {
    if (!this.state.movie) return 'No movie loaded';
    if (this.waitingForFile) return 'Waiting for you to choose the file';
    return (this.playing ? 'Playing' : 'Paused') + ' · ' + fmtTime(this.time()) + ' / ' + fmtTime(this.duration());
  }
}
