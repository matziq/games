// Tests for the ATC LAN server. Run with: node --test tests/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const { createServer, isLanAddress, isAllowedHost, safeJoin, titleFromName } = require('../server.js');

// ---------- pure helpers ----------

test('isLanAddress accepts only private, loopback and link-local addresses', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.254', '192.168.1.5', '169.254.3.4', '::1', '::ffff:192.168.1.2', 'fe80::1%eth0', 'fd12::1']) {
    assert.equal(isLanAddress(a), true, a);
  }
  for (const a of ['8.8.8.8', '172.32.0.1', '100.64.0.1', '2001:db8::1', '', null, 'localhost']) {
    assert.equal(isLanAddress(a), false, String(a));
  }
});

test('isAllowedHost blocks internet names (DNS rebinding)', () => {
  for (const h of ['localhost:8080', '192.168.1.5:8080', '[::1]:8080', 'mypc', 'mypc:8080', 'mypc.local', 'den.lan', 'nas.home.arpa']) {
    assert.equal(isAllowedHost(h), true, h);
  }
  for (const h of ['evil.com', 'evil.com:8080', 'evil.com.', 'a.b.example.org', '', 'bad host', '[nope]']) {
    assert.equal(isAllowedHost(h), false, h);
  }
});

test('safeJoin keeps paths inside the movies folder', () => {
  const base = path.resolve(os.tmpdir(), 'atc-base');
  assert.equal(safeJoin(base, 'a.mp4'), path.join(base, 'a.mp4'));
  assert.equal(safeJoin(base, 'Shows/S01%20E01.mkv'), path.join(base, 'Shows', 'S01 E01.mkv'));
  for (const bad of ['../x.mp4', '%2e%2e/x.mp4', 'a/../../x.mp4', '.hidden/x.mp4', 'C:/x.mp4', '', '%00.mp4', '%E0%A4%A']) {
    assert.equal(safeJoin(base, bad), null, bad);
  }
});

test('titleFromName makes readable titles', () => {
  assert.equal(titleFromName('The_Big.Movie.2019_cinema.mp4'), 'The Big Movie 2019');
  assert.equal(titleFromName('Flower Test (2024).mkv'), 'Flower Test (2024)');
  assert.equal(titleFromName('Surround Test 5.1.webm'), 'Surround Test 5.1');
  assert.equal(titleFromName('Mr. Smith Goes to Washington.mp4'), 'Mr. Smith Goes to Washington');
  assert.equal(titleFromName('Movie.Name.2019.1080p.DDP5.1.x264.mkv'), 'Movie Name 2019 1080p DDP5.1 x264');
  assert.equal(titleFromName('.mp4'), 'Untitled');
});

// ---------- live server ----------

let dir, srv, port;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atc-test-'));
  fs.mkdirSync(path.join(dir, 'movies'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>ATC</title>');
  fs.writeFileSync(path.join(dir, 'movies', 'clip.mp4'), crypto.randomBytes(5000));
  fs.writeFileSync(path.join(dir, 'movies', 'clip.en.srt'), '1\n00:00:01,000 --> 00:00:02,000\nHi\n');
  fs.writeFileSync(path.join(dir, 'movies', 'clips-other.srt'), '1\n00:00:01,000 --> 00:00:02,000\nNo\n');
  srv = createServer({ root: dir, movies: path.join(dir, 'movies'), index: path.join(dir, 'index.html'), quiet: true });
  await new Promise((res) => srv.server.listen(0, '127.0.0.1', res));
  port = srv.server.address().port;
});

after(async () => {
  await new Promise((res) => srv.close(res));
  fs.rmSync(dir, { recursive: true, force: true });
});

function request(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('serves the page, gzip, info and the movie library', async () => {
  const page = await request('GET', '/', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(page.status, 200);
  assert.equal(page.headers['content-encoding'], 'gzip');
  const again = await request('GET', '/', { headers: { 'If-None-Match': page.headers.etag } });
  assert.equal(again.status, 304);
  const info = JSON.parse((await request('GET', '/api/info')).body);
  assert.equal(info.app, 'atc-lan');
  const lib = JSON.parse((await request('GET', '/api/movies')).body);
  assert.equal(lib.movies.length, 1);
  assert.deepEqual(lib.movies[0].subs, ['clip.en.srt']);
  assert.equal(lib.movies[0].title, 'clip');
});

test('rejects unknown Host headers', async () => {
  const r = await request('GET', '/api/info', { headers: { Host: 'evil.example.com' } });
  assert.equal(r.status, 421);
});

test('streams movies with byte ranges', async () => {
  const part = await request('GET', '/media/clip.mp4', { headers: { Range: 'bytes=10-19' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers['content-range'], 'bytes 10-19/5000');
  assert.equal(part.body.length, 10);
  const tail = await request('GET', '/media/clip.mp4', { headers: { Range: 'bytes=-100' } });
  assert.equal(tail.status, 206);
  assert.equal(tail.body.length, 100);
  const bad = await request('GET', '/media/clip.mp4', { headers: { Range: 'bytes=999999-' } });
  assert.equal(bad.status, 416);
  assert.equal((await request('GET', '/media/..%2Findex.html')).status, 404);
  assert.equal((await request('GET', '/media/clip.exe')).status, 404);
});

test('uploads finish atomically and never overwrite', async () => {
  const body = crypto.randomBytes(2048);
  const ok = await request('PUT', '/api/upload?name=' + encodeURIComponent('New Movie.mp4'), { body });
  assert.equal(ok.status, 201);
  assert.ok(fs.readFileSync(path.join(dir, 'movies', 'New Movie.mp4')).equals(body));
  assert.equal((await request('PUT', '/api/upload?name=' + encodeURIComponent('New Movie.mp4'), { body })).status, 409);
  assert.equal((await request('PUT', '/api/upload?name=virus.exe', { body })).status, 400);
  assert.equal((await request('PUT', '/api/upload?name=' + encodeURIComponent('../escape.mp4'), { body: Buffer.from('x') })).status, 201);
  assert.ok(fs.existsSync(path.join(dir, 'movies', 'escape.mp4')), 'path parts are stripped from upload names');
  assert.equal(fs.readdirSync(path.join(dir, 'movies')).filter((n) => n.endsWith('.part')).length, 0);
});

test('uploads can be turned off', async () => {
  const s = createServer({ root: dir, movies: path.join(dir, 'movies'), index: path.join(dir, 'index.html'), quiet: true, upload: false });
  await new Promise((res) => s.server.listen(0, '127.0.0.1', res));
  const p = s.server.address().port;
  const status = await new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: p, method: 'PUT', path: '/api/upload?name=x.mp4', headers: { Host: `127.0.0.1:${p}` } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.end('x');
  });
  assert.equal(status, 403);
  await new Promise((res) => s.close(res));
});

// ---------- WebSocket room ----------

// A tiny RFC 6455 client so the test controls the Origin header exactly like a browser does.
function wsConnect({ origin = `http://127.0.0.1:${port}`, host = `127.0.0.1:${port}` } = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    let buf = Buffer.alloc(0), open = false;
    const inbox = [], waiters = [];
    let markGone;
    const client = {
      inbox,
      closed: false,
      gone: new Promise((res) => { markGone = res; }),
      send(obj) {
        const p = Buffer.from(JSON.stringify(obj));
        const mask = crypto.randomBytes(4);
        let head;
        if (p.length < 126) head = Buffer.from([0x81, 0x80 | p.length]);
        else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(p.length, 2); }
        const m = Buffer.alloc(p.length);
        for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i & 3];
        sock.write(Buffer.concat([head, mask, m]));
      },
      // Resolves with the next message of this type (including ones already received).
      next(type, ms = 2000) {
        const i = inbox.findIndex((m) => m.type === type);
        if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
        return new Promise((res, rej) => {
          const w = { type, res, timer: setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); rej(new Error('timed out waiting for ' + type)); }, ms) };
          waiters.push(w);
        });
      },
      close() { sock.destroy(); },
      // Half-close like a crashed browser: send FIN without a WebSocket close frame.
      end() { sock.end(); }
    };
    sock.on('connect', () => {
      const key = crypto.randomBytes(16).toString('base64');
      sock.write(`GET /ws HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n${origin ? `Origin: ${origin}\r\n` : ''}\r\n`);
    });
    sock.on('error', reject);
    sock.on('close', () => { client.closed = true; markGone(); if (!open) resolve({ status: 0 }); });
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!open) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const status = Number(buf.subarray(0, end).toString().split(' ')[1]);
        buf = buf.subarray(end + 4);
        if (status !== 101) { sock.destroy(); resolve({ status }); return; }
        open = true;
        resolve(client);
      }
      while (buf.length >= 2) {
        const op = buf[0] & 0x0f;
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = buf.readUInt32BE(6); off = 10; }
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (op !== 1) continue;
        const msg = JSON.parse(payload.toString('utf8'));
        const w = waiters.find((x) => x.type === msg.type);
        if (w) { waiters.splice(waiters.indexOf(w), 1); clearTimeout(w.timer); w.res(msg); } else inbox.push(msg);
      }
    });
  });
}

async function join(name, color = '#e53935') {
  const c = await wsConnect();
  assert.ok(c.send, 'upgrade accepted');
  c.send({ type: 'hello', name, color });
  c.welcome = await c.next('welcome');
  return c;
}

test('WebSocket upgrade requires a matching Origin', async () => {
  assert.equal((await wsConnect({ origin: 'http://evil.example.com' })).status, 403);
  assert.equal((await wsConnect({ origin: '' })).status, 403);
  assert.equal((await wsConnect({ host: 'evil.example.com', origin: 'http://evil.example.com' })).status, 403);
});

test('a client that leaves without a close frame is removed and its socket fully closed', async () => {
  const a = await join('Stayer');
  const q = await join('Quitter');
  q.end();
  assert.equal((await a.next('leave')).id, q.welcome.id);
  let timer;
  const stuck = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('server left the half-closed socket open')), 2000); });
  try { await Promise.race([q.gone, stuck]); } finally { clearTimeout(timer); q.close(); a.close(); }
});

test('players share one room: joins, poses, seats, doors, chat and the show', async () => {
  const a = await join('Alice');
  const b = await join('Alice');
  assert.equal(b.welcome.you.name, 'Alice 2', 'names are made unique');
  assert.equal((await a.next('join')).player.name, 'Alice 2');
  assert.equal(b.welcome.players.length, 1);

  // Poses are relayed, and two people cannot claim the same seat.
  a.send({ type: 'pose', x: 30, y: 1, z: 2, yaw: 3.1, seat: 5 });
  const pa = await b.next('poses');
  assert.equal(pa.list[0].id, a.welcome.id);
  assert.equal(pa.list[0].seat, 5);
  b.send({ type: 'pose', x: 31, y: 1, z: 2, yaw: 3.1, seat: 5 });
  const pb = await a.next('poses');
  assert.equal(pb.list[0].seat, -1);

  a.send({ type: 'door', id: 'thW', open: true });
  assert.deepEqual(await b.next('door'), { type: 'door', id: 'thW', open: true, by: a.welcome.id });
  a.send({ type: 'door', id: 'vault', open: true });

  b.send({ type: 'chat', text: 'popcorn?\u0000' });
  const chat = await a.next('chat');
  assert.equal(chat.text, 'popcorn?');
  assert.equal(chat.name, 'Alice 2');

  // Loading starts paused at 0:00; play dims the lights; stop raises them.
  a.send({ type: 'cmd', action: 'load', movie: { kind: 'library', path: 'clip.mp4' } });
  let s = (await b.next('state')).state;
  assert.equal(s.movie.path, 'clip.mp4');
  assert.deepEqual(s.movie.subs, ['clip.en.srt']);
  assert.equal(s.playing, false);
  assert.equal(s.pos, 0);
  await a.next('state');
  b.send({ type: 'cmd', action: 'play', pos: 0 });
  s = (await a.next('state')).state;
  assert.equal(s.playing, true);
  assert.equal(s.lights, false);
  await b.next('state');
  a.send({ type: 'cmd', action: 'seek', pos: 42 });
  s = (await b.next('state')).state;
  assert.equal(s.pos, 42);
  await a.next('state');
  a.send({ type: 'cmd', action: 'stop' });
  s = (await b.next('state')).state;
  assert.equal(s.playing, false);
  assert.equal(s.pos, 0);
  assert.equal(s.lights, true);
  await a.next('state');

  // Library paths cannot escape the movies folder.
  a.send({ type: 'cmd', action: 'load', movie: { kind: 'library', path: '../index.html' } });
  assert.match((await a.next('error')).message, /could not be loaded/);

  // When the last person leaves, the show pauses.
  a.send({ type: 'cmd', action: 'play', pos: 1 });
  await a.next('state');
  await b.next('state');
  b.close();
  assert.equal((await a.next('leave')).id, b.welcome.id);
  a.close();
  await new Promise((res) => setTimeout(res, 150));
  assert.equal(srv.state.playing, false);
  assert.ok(srv.state.pos >= 1);
});
