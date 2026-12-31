#!/usr/bin/env node
'use strict';
// ATC LAN server. Serves the theater page, a shared movie library and one WebSocket room so
// everyone on the same home network watches together. No dependencies; Node 18 or newer.
//
//   node server.js [--port 8080] [--movies ./movies] [--no-upload] [--open]

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const net = require('net');
const zlib = require('zlib');
const crypto = require('crypto');
const { pipeline } = require('stream');

const VERSION = '1.0.0';
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.ogv': 'video/ogg' };
const SUB_TYPES = { '.srt': 'text/plain; charset=utf-8', '.vtt': 'text/vtt; charset=utf-8', '.ass': 'text/plain; charset=utf-8', '.ssa': 'text/plain; charset=utf-8' };
const MAX_PLAYERS = 24;
const MAX_MESSAGE = 64 * 1024;
const SEAT_COUNT = 140;
const DOOR_IDS = ['booth', 'thW', 'thE'];
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

// ---------- network guards ----------

// Only private, loopback and link-local addresses may connect: this server is for a home LAN.
function isLanAddress(addr) {
  if (!addr) return false;
  let a = String(addr).trim().toLowerCase();
  if (a.startsWith('::ffff:')) a = a.slice(7);
  const zone = a.indexOf('%');
  if (zone >= 0) a = a.slice(0, zone);
  if (net.isIPv4(a)) {
    const [p, q] = a.split('.').map(Number);
    return p === 127 || p === 10 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 169 && q === 254);
  }
  if (net.isIPv6(a)) return a === '::1' || /^fe[89ab]/.test(a) || /^f[cd]/.test(a);
  return false;
}

// The Host header must be an IP address, localhost or a local network name. This blocks
// DNS-rebinding pages on the internet from talking to the server through a visitor's browser.
function isAllowedHost(hostHeader) {
  if (!hostHeader) return false;
  let h = String(hostHeader).trim().toLowerCase();
  if (h.startsWith('[')) {
    const end = h.indexOf(']');
    if (end < 0) return false;
    return net.isIPv6(h.slice(1, end));
  }
  h = h.replace(/:\d+$/, '').replace(/\.$/, '');
  if (!h) return false;
  if (net.isIPv4(h) || h === 'localhost') return true;
  if (h === os.hostname().toLowerCase()) return true;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(h)) return false;
  if (!h.includes('.')) return true;
  return /\.(local|lan|home|internal|home\.arpa)$/.test(h);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch {
    return false;
  }
}

// ---------- helpers ----------

function cleanText(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function titleFromName(name) {
  let base = path.basename(String(name)).replace(/\.[^.]+$/, '').replace(/_cinema$/i, '');
  // Release names like "The.Movie.2019" read as words. Names with real spaces keep their dots ("Mr.", "5.1"),
  // and a single-digit number such as 5.1 keeps its dot either way.
  if (!/\s/.test(base)) {
    const digit = (c) => c >= '0' && c <= '9';
    base = base.replace(/\./g, (d, i, s) => (digit(s[i - 1]) && !digit(s[i - 2]) && digit(s[i + 1]) && !digit(s[i + 2]) ? d : ' '));
  }
  return base.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled';
}

function finite(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// Resolves a URL path inside the movies folder, or null if it would escape it.
function safeJoin(base, rel) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { return null; }
  if (decoded.includes('\0')) return null;
  const parts = decoded.split(/[\\/]+/).filter(Boolean);
  if (!parts.length || parts.some((p) => p === '.' || p === '..' || p.startsWith('.') || p.includes(':'))) return null;
  const root = path.resolve(base);
  const full = path.resolve(root, ...parts);
  return full.startsWith(root + path.sep) ? full : null;
}

function toRel(base, full) {
  return path.relative(base, full).split(path.sep).join('/');
}

function stamp() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function lanUrls(port) {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if ((i.family === 'IPv4' || i.family === 4) && !i.internal && isLanAddress(i.address)) out.push(`http://${i.address}:${port}`);
    }
  }
  return out;
}

// ---------- minimal WebSocket (RFC 6455) ----------

class WsConn {
  constructor(socket, { onMessage, onClose }) {
    this.socket = socket;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.buf = Buffer.alloc(0);
    this.frags = [];
    this.fragOp = 0;
    this.fragLen = 0;
    this.closed = false;
    this.lastSeen = Date.now();
    socket.setNoDelay(true);
    socket.on('data', (d) => this.feed(d));
    socket.on('close', () => this._done());
    socket.on('error', () => this._done());
    socket.on('end', () => {
      this._done();
      // HTTP server sockets allow half-open connections, so close our side once the client has.
      if (!socket.writableEnded) socket.end();
    });
  }

  feed(d) {
    this.lastSeen = Date.now();
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (!this.closed && this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      if (b0 & 0x70) return this.close(1002);
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f;
      let len = b1 & 0x7f, off = 2;
      if (!(b1 & 0x80)) return this.close(1002);
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        if (this.buf.readUInt32BE(2) !== 0) return this.close(1009);
        len = this.buf.readUInt32BE(6);
        off = 10;
      }
      if (len > MAX_MESSAGE) return this.close(1009);
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4);
      const payload = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      this._frame(fin, op, payload);
    }
  }

  _frame(fin, op, payload) {
    if (op & 0x8) {
      if (!fin || payload.length > 125) return this.close(1002);
      if (op === 0x8) return this.close(1000);
      if (op === 0x9) return this._send(0xa, payload);
      if (op === 0xa) return undefined;
      return this.close(1002);
    }
    if (op === 0x0) {
      if (!this.frags.length) return this.close(1002);
    } else if (op === 0x1 || op === 0x2) {
      if (this.frags.length) return this.close(1002);
      this.fragOp = op;
      this.fragLen = 0;
    } else return this.close(1002);
    this.fragLen += payload.length;
    if (this.fragLen > MAX_MESSAGE) return this.close(1009);
    this.frags.push(payload);
    if (!fin) return undefined;
    const msg = this.frags.length === 1 ? this.frags[0] : Buffer.concat(this.frags);
    this.frags = [];
    if (this.fragOp === 0x1) this.onMessage(msg.toString('utf8'));
    return undefined;
  }

  _send(op, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let head;
    if (len < 126) head = Buffer.from([0x80 | op, len]);
    else if (len < 65536) {
      head = Buffer.alloc(4);
      head[0] = 0x80 | op;
      head[1] = 126;
      head.writeUInt16BE(len, 2);
    } else {
      head = Buffer.alloc(10);
      head[0] = 0x80 | op;
      head[1] = 127;
      head.writeUInt32BE(0, 2);
      head.writeUInt32BE(len, 6);
    }
    this.socket.write(Buffer.concat([head, payload]));
  }

  send(text) { this._send(0x1, Buffer.from(text, 'utf8')); }
  ping() { this._send(0x9, Buffer.alloc(0)); }
  get backlog() { return this.socket.writableLength; }

  close(code = 1000) {
    if (this.closed) return;
    const p = Buffer.alloc(2);
    p.writeUInt16BE(code, 0);
    this._send(0x8, p);
    this.closed = true;
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 1000).unref();
    this._done();
  }

  _done() {
    if (this._ended) return;
    this._ended = true;
    this.closed = true;
    if (this.onClose) this.onClose();
  }
}

// ---------- server ----------

function createServer(opts = {}) {
  const root = opts.root || __dirname;
  const moviesDir = path.resolve(opts.movies || path.join(root, 'movies'));
  const allowUpload = opts.upload !== false;
  const log = opts.quiet ? () => {} : (...a) => console.log(`[${stamp()}]`, ...a);
  fs.mkdirSync(moviesDir, { recursive: true });

  // ----- page -----
  const indexPath = opts.index || path.join(root, 'index.html');
  let page = null;
  async function getPage() {
    const st = await fsp.stat(indexPath);
    if (!page || page.mtime !== st.mtimeMs) {
      const raw = await fsp.readFile(indexPath);
      page = { mtime: st.mtimeMs, raw, gz: zlib.gzipSync(raw, { level: 9 }), etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"' };
    }
    return page;
  }

  // ----- library -----
  async function findSubs(full) {
    const dir = path.dirname(full);
    const stem = path.basename(full).replace(/\.[^.]+$/, '').toLowerCase();
    let names = [];
    try { names = await fsp.readdir(dir); } catch { return []; }
    return names.filter((n) => SUB_TYPES[path.extname(n).toLowerCase()] && n.toLowerCase().startsWith(stem + '.'))
      .sort().map((n) => toRel(moviesDir, path.join(dir, n)));
  }

  async function scanMovies() {
    const out = [];
    async function walk(dir, depth) {
      let entries = [];
      try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.name.startsWith('.') || /\.part$/i.test(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (depth < 3) await walk(full, depth + 1); continue; }
        const ext = path.extname(e.name).toLowerCase();
        if (!e.isFile() || !VIDEO_TYPES[ext]) continue;
        let st;
        try { st = await fsp.stat(full); } catch { continue; }
        out.push({ path: toRel(moviesDir, full), name: e.name, title: titleFromName(e.name), size: st.size, ext: ext.slice(1), subs: await findSubs(full), mtime: st.mtimeMs });
      }
    }
    await walk(moviesDir, 0);
    return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
  }

  // ----- room state -----
  const players = new Map();
  const doors = Object.fromEntries(DOOR_IDS.map((d) => [d, false]));
  const state = { movie: null, playing: false, pos: 0, ref: Date.now(), lights: true, volume: 0.8, rev: 0 };
  let nextId = 1, loadId = 0;

  const currentPos = () => (state.playing ? state.pos + (Date.now() - state.ref) / 1000 : state.pos);
  const pub = (p) => ({ id: p.id, name: p.name, color: p.color, x: p.x, y: p.y, z: p.z, yaw: p.yaw, seat: p.seat });

  function broadcast(obj, except) {
    const text = JSON.stringify(obj);
    for (const p of players.values()) if (p.joined && p !== except) p.conn.send(text);
  }

  function broadcastState(by, action) {
    state.rev++;
    broadcast({ type: 'state', state, by: by ? by.id : 0, action });
  }

  async function command(p, m) {
    const dur = state.movie && state.movie.duration ? state.movie.duration : Infinity;
    const pos = (v, fb) => clamp(finite(v, fb), 0, dur);
    switch (m.action) {
      case 'load': {
        const movie = await sanitizeMovie(m.movie);
        if (!movie) { p.conn.send(JSON.stringify({ type: 'error', message: 'That movie could not be loaded.' })); return; }
        movie.loadId = ++loadId;
        Object.assign(state, { movie, playing: false, pos: 0, ref: Date.now() });
        log(`${p.name} loaded "${movie.title}"`);
        break;
      }
      case 'play':
        if (!state.movie) return;
        Object.assign(state, { pos: pos(m.pos, currentPos()), playing: true, ref: Date.now(), lights: false });
        break;
      case 'pause':
        if (!state.movie) return;
        Object.assign(state, { pos: pos(m.pos, currentPos()), playing: false, ref: Date.now() });
        break;
      case 'seek':
        if (!state.movie) return;
        Object.assign(state, { pos: pos(m.pos, currentPos()), ref: Date.now() });
        break;
      case 'stop':
        if (!state.movie) return;
        Object.assign(state, { pos: 0, playing: false, ref: Date.now(), lights: true });
        break;
      case 'reset':
        Object.assign(state, { movie: null, pos: 0, playing: false, ref: Date.now(), lights: true });
        break;
      case 'lights':
        state.lights = !!m.on;
        break;
      case 'volume':
        state.volume = clamp(finite(m.v, state.volume), 0, 1);
        break;
      case 'meta': {
        const d = finite(m.duration, 0);
        if (!state.movie || state.movie.duration || !(d > 0 && d < 48 * 3600)) return;
        state.movie.duration = d;
        break;
      }
      case 'ended':
        if (!state.playing || !state.movie || !state.movie.duration || currentPos() < state.movie.duration - 3) return;
        Object.assign(state, { pos: state.movie.duration, playing: false, ref: Date.now(), lights: true });
        break;
      default:
        return;
    }
    broadcastState(p, m.action);
  }

  async function sanitizeMovie(m) {
    if (!m || typeof m !== 'object') return null;
    if (m.kind === 'library') {
      const rel = String(m.path || '');
      const full = safeJoin(moviesDir, rel.split('/').map(encodeURIComponent).join('/'));
      if (!full || !VIDEO_TYPES[path.extname(full).toLowerCase()]) return null;
      let st;
      try { st = await fsp.stat(full); } catch { return null; }
      if (!st.isFile()) return null;
      const name = path.basename(full);
      return { kind: 'library', path: toRel(moviesDir, full), name, size: st.size, title: titleFromName(name), subs: await findSubs(full) };
    }
    if (m.kind === 'local') {
      const name = cleanText(m.name, 255);
      if (!name) return null;
      return { kind: 'local', name, size: Math.max(0, Math.floor(finite(m.size, 0))), title: cleanText(m.title, 120) || titleFromName(name) };
    }
    return null;
  }

  function uniqueName(name, self) {
    const taken = new Set([...players.values()].filter((p) => p !== self && p.joined).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 100; i++) {
      const n = `${name.slice(0, 17)} ${i}`;
      if (!taken.has(n.toLowerCase())) return n;
    }
    return name;
  }

  function onMessage(p, text) {
    const now = Date.now();
    if (now - p.rateAt >= 1000) { p.rateAt = now; p.rateN = 0; }
    if (++p.rateN > 40) {
      if (p.rateN > 200) p.conn.close(1008);
      return;
    }
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.type !== 'string') return;
    if (m.type === 'ping') { p.conn.send(JSON.stringify({ type: 'pong', t: finite(m.t, 0), s: Date.now() })); return; }
    if (!p.joined) {
      if (m.type !== 'hello') return;
      if ([...players.values()].filter((o) => o.joined).length >= MAX_PLAYERS) {
        p.conn.send(JSON.stringify({ type: 'error', message: `The theater is full (${MAX_PLAYERS} people).` }));
        p.conn.close(1013);
        return;
      }
      p.name = uniqueName(cleanText(m.name, 20) || 'Guest ' + p.id, p);
      p.color = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#3b8cf0';
      p.joined = true;
      const others = [...players.values()].filter((o) => o.joined && o !== p).map(pub);
      p.conn.send(JSON.stringify({ type: 'welcome', id: p.id, you: { name: p.name, color: p.color }, players: others, state, doors, serverTime: Date.now() }));
      broadcast({ type: 'join', player: pub(p) }, p);
      log(`${p.name} joined from ${p.addr} (${others.length + 1} inside)`);
      return;
    }
    switch (m.type) {
      case 'pose': {
        p.x = clamp(finite(m.x, p.x), -200, 200);
        p.y = clamp(finite(m.y, p.y), -5, 30);
        p.z = clamp(finite(m.z, p.z), -200, 200);
        p.yaw = finite(m.yaw, p.yaw) % (Math.PI * 4);
        let seat = Math.floor(finite(m.seat, -1));
        if (seat < 0 || seat >= SEAT_COUNT) seat = -1;
        if (seat >= 0) for (const o of players.values()) if (o !== p && o.seat === seat) seat = -1;
        p.seat = seat;
        p.dirty = true;
        break;
      }
      case 'door':
        if (!DOOR_IDS.includes(m.id)) return;
        doors[m.id] = !!m.open;
        broadcast({ type: 'door', id: m.id, open: doors[m.id], by: p.id });
        break;
      case 'chat': {
        const t = cleanText(m.text, 300);
        if (!t || now - p.chatAt < 500) return;
        p.chatAt = now;
        broadcast({ type: 'chat', id: p.id, name: p.name, color: p.color, text: t });
        break;
      }
      case 'cmd':
        command(p, m).catch((err) => log('Command failed:', err.message));
        break;
    }
  }

  function addConnection(socket, addr) {
    const p = { id: nextId++, name: '', color: '#3b8cf0', joined: false, addr, createdAt: Date.now(), x: 0, y: -0.15, z: 42, yaw: 0, seat: -1, dirty: false, rateAt: 0, rateN: 0, chatAt: 0 };
    p.conn = new WsConn(socket, {
      onMessage: (t) => onMessage(p, t),
      onClose: () => {
        if (!players.has(p.id)) return;
        players.delete(p.id);
        if (!p.joined) return;
        broadcast({ type: 'leave', id: p.id });
        const left = [...players.values()].filter((o) => o.joined).length;
        log(`${p.name} left (${left} inside)`);
        if (!left && state.playing) {
          Object.assign(state, { pos: currentPos(), playing: false, ref: Date.now() });
          state.rev++;
        }
      }
    });
    players.set(p.id, p);
    return p;
  }

  // Pose batches go out 15 times a second, only for people who moved.
  const poseTimer = setInterval(() => {
    const moved = [];
    for (const p of players.values()) if (p.joined && p.dirty) { p.dirty = false; moved.push(p); }
    if (!moved.length) return;
    for (const r of players.values()) {
      if (!r.joined || r.conn.backlog > 1 << 20) continue;
      const list = moved.filter((p) => p !== r).map(pub);
      if (list.length) r.conn.send(JSON.stringify({ type: 'poses', list }));
    }
  }, 66);

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const p of players.values()) {
      if (now - p.conn.lastSeen > 40000 || p.conn.backlog > 8 << 20 || (!p.joined && now - p.createdAt > 15000)) p.conn.close(1001);
      else p.conn.ping();
    }
  }, 15000);

  // ----- HTTP -----
  const json = (res, code, obj) => {
    const body = Buffer.from(JSON.stringify(obj));
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  const text = (res, code, msg) => {
    res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(msg);
  };

  async function serveMedia(req, res, rel) {
    const full = safeJoin(moviesDir, rel);
    const type = full && (VIDEO_TYPES[path.extname(full).toLowerCase()] || SUB_TYPES[path.extname(full).toLowerCase()]);
    if (!type) return text(res, 404, 'Not found');
    let st;
    try { st = await fsp.stat(full); } catch { return text(res, 404, 'Not found'); }
    if (!st.isFile()) return text(res, 404, 'Not found');
    const size = st.size;
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', 'Last-Modified': st.mtime.toUTCString() };
    let start = 0, end = size - 1, code = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
    if (m && (m[1] || m[2])) {
      if (m[1] === '') { start = Math.max(0, size - Number(m[2])); }
      else { start = Number(m[1]); if (m[2] !== '') end = Math.min(Number(m[2]), size - 1); }
      if (start >= size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      code = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    headers['Content-Length'] = size ? end - start + 1 : 0;
    res.writeHead(code, headers);
    if (req.method === 'HEAD' || !size) return res.end();
    pipeline(fs.createReadStream(full, { start, end, highWaterMark: 1 << 20 }), res, () => {});
    return undefined;
  }

  async function handleUpload(req, res, url) {
    if (!allowUpload) return json(res, 403, { error: 'Uploads are turned off on this server.' });
    const name = path.basename(String(url.searchParams.get('name') || '').replace(/\\/g, '/'))
      .replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/^[.\s]+/, '').trim().slice(0, 200)
      .replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '_$1');
    const ext = path.extname(name).toLowerCase();
    if (!name || (!VIDEO_TYPES[ext] && !SUB_TYPES[ext])) return json(res, 400, { error: 'Only video files (.mp4 .m4v .mov .webm .mkv .ogv) and subtitles (.srt .vtt .ass .ssa) can be uploaded.' });
    const dest = path.join(moviesDir, name);
    if (fs.existsSync(dest)) return json(res, 409, { error: `"${name}" is already in the library.` });
    const need = finite(req.headers['content-length'], 0);
    if (fsp.statfs) {
      try {
        const s = await fsp.statfs(moviesDir);
        if (need && s.bavail * s.bsize < need + 512 * 1024 * 1024) return json(res, 507, { error: 'The server computer does not have enough free disk space for that file.' });
      } catch { /* unknown free space */ }
    }
    const part = dest + '.' + crypto.randomBytes(4).toString('hex') + '.part';
    log(`Upload started: ${name}`);
    pipeline(req, fs.createWriteStream(part, { flags: 'wx' }), async (err) => {
      if (err) {
        await fsp.rm(part, { force: true }).catch(() => {});
        if (!res.headersSent) json(res, 400, { error: 'The upload did not finish.' });
        log(`Upload failed: ${name}`);
        return;
      }
      if (fs.existsSync(dest)) {
        await fsp.rm(part, { force: true }).catch(() => {});
        return json(res, 409, { error: `"${name}" is already in the library.` });
      }
      try {
        await fsp.rename(part, dest);
      } catch (e) {
        await fsp.rm(part, { force: true }).catch(() => {});
        return json(res, 500, { error: 'Could not save the file: ' + e.code });
      }
      log(`Upload finished: ${name}`);
      json(res, 201, { ok: true, path: toRel(moviesDir, dest) });
      broadcast({ type: 'library' });
      return undefined;
    });
    return undefined;
  }

  async function handle(req, res) {
    const addr = req.socket.remoteAddress;
    if (!isLanAddress(addr)) { req.socket.destroy(); return; }
    if (!isAllowedHost(req.headers.host)) return text(res, 421, 'Use this server by its local IP address or computer name.');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const url = new URL(req.url, 'http://local');
    const p = url.pathname;
    if (req.method === 'PUT' && p === '/api/upload') return handleUpload(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'Method not allowed');
    if (p === '/' || p === '/index.html') {
      let pg;
      try { pg = await getPage(); } catch { return text(res, 500, 'index.html is missing. Run: node tools/build.mjs'); }
      if (req.headers['if-none-match'] === pg.etag) { res.writeHead(304); return res.end(); }
      const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const body = gz ? pg.gz : pg.raw;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-cache', ETag: pg.etag,
        Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), 'X-Frame-Options': 'SAMEORIGIN'
      });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    if (p === '/api/info') return json(res, 200, { app: 'atc-lan', version: VERSION, players: [...players.values()].filter((o) => o.joined).length, upload: allowUpload });
    if (p === '/api/movies') return json(res, 200, { movies: await scanMovies(), upload: allowUpload });
    if (p.startsWith('/media/')) return serveMedia(req, res, p.slice(7));
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    return text(res, 404, 'Not found');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      log('Request failed:', err.message);
      if (!res.headersSent) text(res, 500, 'Server error');
      else res.destroy();
    });
  });
  server.requestTimeout = 0; // long uploads
  server.headersTimeout = 20000;
  server.keepAliveTimeout = 5000;

  server.on('upgrade', (req, socket) => {
    const reject = (code, msg) => { socket.end(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    if (!isLanAddress(socket.remoteAddress)) { socket.destroy(); return; }
    let pathname = '';
    try { pathname = new URL(req.url, 'http://local').pathname; } catch { /* bad url */ }
    if (pathname !== '/ws') return reject(404, 'Not Found');
    if (!isAllowedHost(req.headers.host) || !sameOrigin(req)) return reject(403, 'Forbidden');
    const key = req.headers['sec-websocket-key'];
    if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key || req.headers['sec-websocket-version'] !== '13') return reject(400, 'Bad Request');
    if (players.size >= MAX_PLAYERS * 2) return reject(503, 'Service Unavailable');
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    addConnection(socket, socket.remoteAddress);
    return undefined;
  });

  server.on('clientError', (err, socket) => socket.destroy());

  // Stops timers, says goodbye to every WebSocket and closes idle keep-alive connections, so
  // the process can exit (server.close alone waits for upgraded sockets forever).
  function close(cb) {
    clearInterval(poseTimer);
    clearInterval(heartbeat);
    for (const p of players.values()) p.conn.close(1001);
    server.close(cb);
    if (server.closeAllConnections) server.closeAllConnections();
  }

  return { server, close, moviesDir, state, players };
}

module.exports = { createServer, isLanAddress, isAllowedHost, safeJoin, titleFromName };

// ---------- command line ----------

if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node server.js [--port 8080] [--movies <folder>] [--no-upload] [--open]');
    process.exit(0);
  }
  const port = Number(get('--port', process.env.PORT || 8080));
  const { server, close, moviesDir } = createServer({ movies: get('--movies', undefined), upload: !args.includes('--no-upload') });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`\nPort ${port} is already in use. Is the ATC server already running? Try: node server.js --port ${port + 1}\n`);
    else console.error(err);
    process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => {
    const urls = lanUrls(port);
    console.log('\n  ATC · American Theatre Company LAN server\n');
    console.log(`  On this computer:   http://localhost:${port}`);
    for (const u of urls) console.log(`  On your network:    ${u}`);
    if (!urls.length) console.log('  (No local network address found. Is this computer connected to Wi-Fi or Ethernet?)');
    console.log(`\n  Movie folder: ${moviesDir}`);
    console.log('  Only computers on your local network can connect. Press Ctrl+C to stop.\n');
    if (args.includes('--open')) {
      const { exec } = require('child_process');
      const u = `http://localhost:${port}`;
      const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open "${u}"` : `xdg-open "${u}"`;
      exec(cmd, () => {});
    }
  });
  const stop = () => { close(); setTimeout(() => process.exit(0), 300).unref(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
