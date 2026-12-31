import { fmtTime, fmtBytes, escapeHtml, store, clamp } from './util.js';
import { PALETTE } from './config.js';

const $ = (id) => document.getElementById(id);

// DOM side of the game: loading screen, welcome card, control bar, dialogs, chat and toasts.
export class UI {
  constructor() {
    this.a = {}; // actions supplied by main
    this.seekDrag = false;
    this.typing = false;
    this.barHidden = false;
    this.hintText = '';
    this.lastBar = '';
    this.askMovie = null;
    this.chatTimers = new Set();
    this.color = store.get('color', PALETTE[Math.floor(Math.random() * PALETTE.length)]);

    // Keep the hint just above the control bar, however many rows it wraps to.
    const bar = $('bar');
    const fitHint = () => document.body.style.setProperty('--barH', bar.offsetHeight + 'px');
    if (window.ResizeObserver) new ResizeObserver(fitHint).observe(bar);
    else window.addEventListener('resize', fitHint);
    fitHint();

    document.addEventListener('click', (e) => {
      const close = e.target.closest('[data-close]');
      if (close) this.close(close.dataset.close);
      const act = e.target.closest('[data-act]');
      if (act) {
        const fn = this.a[act.dataset.act];
        if (fn) fn();
        act.blur();
      }
    });
    for (const id of ['library', 'help']) {
      $(id).addEventListener('mousedown', (e) => { if (e.target.id === id) this.close(id); });
    }

    const seek = $('seek');
    seek.addEventListener('input', () => {
      this.seekDrag = true;
      const d = this.a.duration ? this.a.duration() : 0;
      $('time').textContent = fmtTime((seek.value / 1000) * d) + ' / ' + fmtTime(d);
    });
    seek.addEventListener('change', () => {
      this.seekDrag = false;
      if (this.a.seek) this.a.seek(seek.value / 1000);
      seek.blur();
    });
    const vol = $('vol');
    vol.value = Math.round(store.get('vol', 0.8) * 100);
    vol.addEventListener('input', () => {
      store.set('vol', vol.value / 100);
      if (this.a.volume) this.a.volume(vol.value / 100);
    });
    vol.addEventListener('change', () => vol.blur());

    const pick = (inputId, fn) => {
      const el = $(inputId);
      el.addEventListener('change', () => {
        const f = el.files && el.files[0];
        el.value = '';
        if (f) fn(f);
      });
      return el;
    };
    pick('fileMovie', (f) => { this.close('library'); this.a.localFile && this.a.localFile(f); });
    pick('fileMatch', (f) => { this.askForFile(null); this.a.matchFile && this.a.matchFile(f); });
    pick('fileUpload', (f) => this.a.upload && this.a.upload(f));
    pick('fileSubs', (f) => this.a.subsFile && this.a.subsFile(f));
    $('libLocal').addEventListener('click', () => $('fileMovie').click());
    $('libUpload').addEventListener('click', () => $('fileUpload').click());
    $('libRefresh').addEventListener('click', () => this.a.refreshLibrary && this.a.refreshLibrary());
    $('askPick').addEventListener('click', () => $('fileMatch').click());
    $('askLater').addEventListener('click', () => $('askfile').classList.add('hidden'));
    $('gestureBtn').addEventListener('click', () => {
      $('gesture').classList.add('hidden');
      if (this.a.gesture) this.a.gesture();
    });

    const chat = $('chatInput');
    chat.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = chat.value.trim();
        if (text && this.a.chat) this.a.chat(text);
        this.closeChat();
      } else if (e.key === 'Escape') this.closeChat();
    });
    chat.addEventListener('blur', () => { if (this.typing) this.closeChat(); });
  }

  bind(actions) { Object.assign(this.a, actions); }

  // ---------- loading and welcome ----------
  setLoading(f, text) {
    $('loadBar').style.transform = `scaleX(${clamp(f, 0, 1)})`;
    if (text) $('loadText').textContent = text;
  }

  hideLoading() { $('loading').classList.add('hidden'); }

  fatal(text) {
    $('loading').classList.remove('hidden');
    $('loadText').textContent = text;
    $('loadBar').style.background = '#d7192a';
  }

  // Resolves with { name, color } when the visitor presses Enter. onEnter runs inside the click.
  welcome(netText, lan, onEnter) {
    const card = $('welcome');
    const name = $('wName');
    name.value = store.get('name', '');
    const sw = $('wColors');
    sw.innerHTML = '';
    for (const c of PALETTE) {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.style.background = c;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', c);
      b.setAttribute('aria-checked', String(c === this.color));
      b.addEventListener('click', () => {
        this.color = c;
        for (const o of sw.children) o.setAttribute('aria-checked', String(o === b));
      });
      sw.appendChild(b);
    }
    const net = $('wNet');
    net.innerHTML = netText;
    net.classList.toggle('lan', lan);
    card.classList.remove('hidden');
    setTimeout(() => name.focus(), 50);
    return new Promise((resolve) => {
      const go = () => {
        const n = name.value.trim().replace(/\s+/g, ' ').slice(0, 20) || 'Guest ' + Math.floor(100 + Math.random() * 900);
        store.set('name', name.value.trim() ? n : '');
        store.set('color', this.color);
        card.classList.add('hidden');
        $('hud').classList.remove('hidden');
        if (onEnter) onEnter();
        resolve({ name: n, color: this.color });
      };
      $('wEnter').onclick = go;
      name.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); };
    });
  }

  setNet(text, lan) {
    const p = $('netPill');
    p.textContent = text;
    p.classList.toggle('lan', lan);
  }

  // ---------- control bar ----------
  updateBar(pb) {
    const d = pb.duration(), t = pb.time();
    const key = [pb.playing, Math.floor(t), Math.floor(d), pb.state.lights, pb.subsOn, !!pb.movie].join('|');
    if (key === this.lastBar) return;
    this.lastBar = key;
    $('bPlay').textContent = pb.playing ? '❚❚ Pause' : '▶ Play';
    $('bLights').setAttribute('aria-pressed', String(pb.state.lights));
    $('bLights').textContent = pb.state.lights ? 'Lights on' : 'Lights off';
    $('bSubs').setAttribute('aria-pressed', String(pb.subsOn));
    if (!this.seekDrag) {
      $('seek').value = d ? Math.round((t / d) * 1000) : 0;
      $('time').textContent = fmtTime(t) + ' / ' + fmtTime(d);
    }
  }

  setPressed(id, on) { $(id).setAttribute('aria-pressed', String(!!on)); }

  toggleBar(force) {
    this.barHidden = force ?? !this.barHidden;
    document.body.classList.toggle('nobar', this.barHidden);
  }

  // ---------- hints and toasts ----------
  setHint(text) {
    if (text === this.hintText) return;
    this.hintText = text;
    const h = $('hint');
    if (text) h.textContent = text;
    h.classList.toggle('show', !!text);
  }

  toast(text, ms = 3500) {
    const box = $('toasts');
    for (const t of box.children) {
      if (t.dataset.text === text) { clearTimeout(t._timer); t._timer = setTimeout(() => t.remove(), ms); return; }
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.dataset.text = text;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    el._timer = setTimeout(() => el.remove(), ms);
  }

  needsGesture() { $('gesture').classList.remove('hidden'); }

  // ---------- dialogs ----------
  isOpen(id) { return !$(id).classList.contains('hidden'); }
  anyDialog() { return this.isOpen('library') || this.isOpen('help') || this.isOpen('welcome'); }
  open(id) { $(id).classList.remove('hidden'); }
  close(id) { $(id).classList.add('hidden'); }
  closeAll() { this.close('library'); this.close('help'); }

  pickLocalFile() { $('fileMovie').click(); }
  pickSubtitleFile() { $('fileSubs').click(); }

  openLibrary(lan) {
    $('libLan').classList.toggle('hidden', !lan);
    this.open('library');
    if (lan && this.a.refreshLibrary) this.a.refreshLibrary();
  }

  setLibrary(list, canUpload) {
    const box = $('libList');
    $('libUpload').classList.toggle('hidden', !canUpload);
    if (!list.length) {
      box.innerHTML = '<p class="small">No movies yet. Put video files in the server\'s <b>movies</b> folder, or upload one below.</p>';
      return;
    }
    box.innerHTML = '';
    for (const m of list) {
      const b = document.createElement('button');
      b.className = 'item';
      b.innerHTML = `<span>${escapeHtml(m.title)}</span>${m.subs && m.subs.length ? '<span class="badge">CC</span>' : ''}<span class="meta">${escapeHtml(m.ext.toUpperCase())} · ${fmtBytes(m.size)}</span>`;
      b.title = m.path;
      b.addEventListener('click', () => { this.close('library'); if (this.a.libraryPick) this.a.libraryPick(m); });
      box.appendChild(b);
    }
  }

  setUpload(f, text) {
    const p = $('libProgress');
    p.classList.toggle('hidden', f == null);
    if (f == null) return;
    p.firstElementChild.style.width = clamp(f, 0, 1) * 100 + '%';
    p.lastElementChild.textContent = text;
  }

  askForFile(movie) {
    this.askMovie = movie;
    const el = $('askfile');
    if (!movie) { el.classList.add('hidden'); return; }
    $('askTitle').textContent = `Now playing: ${movie.title}`;
    el.classList.remove('hidden');
  }

  // ---------- people and chat ----------
  setPeople(list) {
    const el = $('people');
    el.classList.toggle('hidden', list.length < 2);
    el.innerHTML = `<h4>IN THE THEATER · ${list.length}</h4>` + list.map((p) =>
      `<div class="who"><span class="dot" style="background:${escapeHtml(p.color)}"></span><span>${escapeHtml(p.name)}${p.me ? ' (you)' : ''}</span><span class="where">${escapeHtml(p.where)}</span></div>`).join('');
  }

  openChat() {
    const c = $('chatInput');
    this.typing = true;
    c.classList.remove('hidden');
    $('chat').classList.add('open');
    c.value = '';
    setTimeout(() => c.focus(), 0);
  }

  closeChat() {
    this.typing = false;
    const c = $('chatInput');
    c.classList.add('hidden');
    $('chat').classList.remove('open');
    c.blur();
  }

  addChat(m) {
    const log = $('chatLog');
    const el = document.createElement('div');
    el.className = 'msg' + (m.system ? ' sys' : '');
    if (m.system) el.textContent = m.text;
    else el.innerHTML = `<b style="color:${escapeHtml(m.color)}">${escapeHtml(m.name)}:</b> ${escapeHtml(m.text)}`;
    log.appendChild(el);
    while (log.children.length > 40) log.firstChild.remove();
    setTimeout(() => el.classList.add('old'), 12000);
  }
}
