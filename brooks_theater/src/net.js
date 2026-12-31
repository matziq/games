// WebSocket client for the LAN server. Server time is used as the shared playback clock.
export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.offset = 0;
    this.samples = [];
    this.handlers = new Map();
    this.connected = false;
    this.info = null;
    this._pingTimer = null;
  }

  async detect() {
    // The LAN server serves this page only at / and /index.html. Anywhere else (a file, or a
    // static web host such as the games hub) there's no server to find, so skip the request.
    if (!/^https?:$/.test(location.protocol) || !/^\/(index\.html)?$/.test(location.pathname)) return null;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 2500);
      const r = await fetch('/api/info', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) return null;
      const j = await r.json();
      this.info = j && j.app === 'atc-lan' ? j : null;
      return this.info;
    } catch {
      return null;
    }
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  _emit(type, msg) {
    for (const fn of this.handlers.get(type) || []) {
      try { fn(msg); } catch (err) { console.error(err); }
    }
  }

  now() {
    return Date.now() + this.offset;
  }

  connect(name, color) {
    return new Promise((resolve, reject) => {
      const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        this.send('hello', { name, color });
        this._ping();
        let n = 0;
        const burst = setInterval(() => { this._ping(); if (++n >= 5) clearInterval(burst); }, 250);
        this._pingTimer = setInterval(() => this._ping(), 8000);
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === 'pong') {
          const now = Date.now();
          const rtt = now - msg.t;
          this.samples.push({ rtt, off: msg.s + rtt / 2 - now });
          if (this.samples.length > 10) this.samples.shift();
          const best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
          this.offset = best.off;
          this.rtt = best.rtt;
          return;
        }
        if (msg.type === 'welcome') {
          this.id = msg.id;
          this.connected = true;
          this.offset = msg.serverTime - Date.now();
          if (!settled) { settled = true; resolve(msg); }
        }
        if (msg.type === 'error' && !settled) { settled = true; reject(new Error(msg.message)); }
        this._emit(msg.type, msg);
      };
      ws.onclose = () => {
        const was = this.connected;
        this.connected = false;
        clearInterval(this._pingTimer);
        if (!settled) { settled = true; reject(new Error('Could not connect to the LAN server.')); }
        if (was) this._emit('disconnect', {});
      };
      ws.onerror = () => {};
    });
  }

  _ping() {
    this.send('ping', { t: Date.now() });
  }

  send(type, data) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ type, ...data }));
  }
}
