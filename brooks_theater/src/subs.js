// Subtitle loading: .srt / .vtt / .ass files, and text subtitle tracks inside .mkv files.

function ts(s) {
  const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(s || '');
  if (!m) return NaN;
  return (+(m[1] || 0)) * 3600 + +m[2] * 60 + +m[3] + +(m[4] + '000').slice(0, 3) / 1000;
}

export function cleanText(t) {
  return String(t)
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\N/gi, '\n')
    .replace(/\\h/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\r/g, '')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
}

export function parseSRTorVTT(text) {
  const cues = [];
  const blocks = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const b of blocks) {
    const lines = b.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, z] = lines[i].split('-->');
    const start = ts(a), end = ts(z);
    const txt = cleanText(lines.slice(i + 1).join('\n'));
    if (isFinite(start) && isFinite(end) && txt) cues.push({ start, end, text: txt });
  }
  return cues.sort((p, q) => p.start - q.start);
}

export function parseASS(text) {
  const cues = [];
  let fmt = null, inEvents = false;
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (/^\[events\]/i.test(line)) { inEvents = true; continue; }
    if (/^\[/.test(line)) { inEvents = false; continue; }
    if (inEvents && /^Format:/i.test(line)) fmt = line.slice(7).split(',').map((s) => s.trim().toLowerCase());
    else if (/^Dialogue:/i.test(line)) {
      const f = fmt || ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
      const parts = line.slice(9).split(',');
      const head = parts.slice(0, f.length - 1).map((s) => s.trim());
      const start = ts(head[f.indexOf('start')]), end = ts(head[f.indexOf('end')]);
      const txt = cleanText(parts.slice(f.length - 1).join(','));
      if (isFinite(start) && isFinite(end) && txt) cues.push({ start, end, text: txt });
    }
  }
  return cues.sort((p, q) => p.start - q.start);
}

export function parseSubtitleFile(name, text) {
  return /\.(ass|ssa)$/i.test(name) ? parseASS(text) : parseSRTorVTT(text);
}

// Finds the active cue text for time t (cues are sorted by start).
export class CueTrack {
  constructor(cues) {
    this.cues = cues;
    this.i = 0;
  }

  at(t) {
    const c = this.cues;
    if (!c.length) return null;
    if (this.i >= c.length || c[this.i].start > t || t - c[this.i].start > 60) {
      let lo = 0, hi = c.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (c[mid].start <= t) lo = mid; else hi = mid - 1;
      }
      this.i = lo;
    }
    while (this.i + 1 < c.length && c[this.i + 1].start <= t) this.i++;
    const out = [];
    for (let k = Math.max(0, this.i - 3); k <= this.i; k++) if (c[k].start <= t && t < c[k].end) out.push(c[k].text);
    return out.length ? out.join('\n') : null;
  }
}

// ---------- MKV text subtitle extraction (runs in a worker; must stay self-contained) ----------

function mkvWorker() {
  const CHUNK = 8 * 1024 * 1024;
  const SEGMENT = 0x18538067, INFO = 0x1549a966, TCSCALE = 0x2ad7b1, TRACKS = 0x1654ae6b, TRACK = 0xae;
  const TNUM = 0xd7, TTYPE = 0x83, CODEC = 0x86, LANG = 0x22b59c, LANGIETF = 0x22b59d, NAME = 0x536e;
  const DEF = 0x88, FORCED = 0x55aa, ENCODINGS = 0x6d80, CLUSTER = 0x1f43b675, TIMECODE = 0xe7;
  const SIMPLE = 0xa3, GROUP = 0xa0, BLOCK = 0xa1, DURATION = 0x9b;
  const TOP = new Set([0x114d9b74, INFO, TRACKS, CLUSTER, 0x1c53bb6b, 0x1043a770, 0x1254c367, 0x1941a469]);
  const td = new TextDecoder('utf-8');
  const DONE = { done: true };

  // Synchronous walk over a small EBML buffer (used for nested track settings).
  function walk(b, fn) {
    let p = 0;
    while (p < b.length) {
      let len = 1;
      while (len <= 4 && !(b[p] & (0x80 >> (len - 1)))) len++;
      let id = 0;
      for (let i = 0; i < len; i++) id = id * 256 + b[p + i];
      p += len;
      let sl = 1;
      while (sl <= 8 && !(b[p] & (0x80 >> (sl - 1)))) sl++;
      let v = b[p] & (0xff >> sl);
      for (let i = 1; i < sl; i++) v = v * 256 + b[p + i];
      p += sl;
      if (len > 4 || sl > 8 || p + v > b.length) return;
      fn(id, b.subarray(p, p + v));
      p += v;
    }
  }
  const uint = (b) => { let v = 0; for (const x of b) v = v * 256 + x; return v; };

  async function inflate(data) {
    const ds = new DecompressionStream('deflate');
    const stream = new Blob([data]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  self.onmessage = async (ev) => {
    const file = ev.data.file;
    const size = file.size;
    let buf = new Uint8Array(0), bufStart = 0, pos = 0, lastProgress = 0;
    const ensure = async (n) => {
      if (pos >= bufStart && pos + n <= bufStart + buf.length) return;
      if (pos >= size) return;
      const end = Math.min(size, pos + Math.max(n, CHUNK));
      buf = new Uint8Array(await file.slice(pos, end).arrayBuffer());
      bufStart = pos;
    };
    const at = (i) => buf[pos - bufStart + i];
    const readHeader = async () => {
      if (pos >= size) return null;
      await ensure(Math.min(12, size - pos));
      const b = at(0);
      let len = 1;
      while (len <= 4 && !(b & (0x80 >> (len - 1)))) len++;
      if (len > 4) return null;
      let id = 0;
      for (let i = 0; i < len; i++) id = id * 256 + at(i);
      const s = at(len);
      let sl = 1;
      while (sl <= 8 && !(s & (0x80 >> (sl - 1)))) sl++;
      if (sl > 8) return null;
      let val = s & (0xff >> sl), unknown = val === (0xff >> sl);
      for (let i = 1; i < sl; i++) {
        const v = at(len + i);
        if (v !== 0xff) unknown = false;
        val = val * 256 + v;
      }
      const head = pos;
      pos += len + sl;
      return { id, size: unknown ? -1 : val, start: pos, head };
    };
    const readBytes = async (n) => {
      await ensure(n);
      const o = pos - bufStart;
      const out = buf.slice(o, o + n);
      pos += n;
      return out;
    };

    const tracks = new Map();
    const cues = new Map();
    let scale = 1e6, clusterTc = 0;
    const textTrack = (t) => t && t.type === 0x11 && /^S_TEXT\//.test(t.codec);

    const result = () => [...tracks.values()].filter((t) => t.type === 0x11).map((t) => ({
      number: t.number, codec: t.codec, lang: t.lang, ietf: t.ietf, name: t.name, def: t.def, forced: t.forced, cues: cues.get(t.number) || []
    }));

    const decode = async (t, data, startSec, durSec) => {
      if (t.comp) {
        if (t.comp.algo === 3) {
          const merged = new Uint8Array(t.comp.settings.length + data.length);
          merged.set(t.comp.settings);
          merged.set(data, t.comp.settings.length);
          data = merged;
        } else if (t.comp.algo === 0) {
          try { data = await inflate(data); } catch { return; }
        } else return;
      }
      let text = td.decode(data);
      if (/ASS|SSA/.test(t.codec)) text = text.split(',').slice(8).join(',');
      if (!cues.has(t.number)) cues.set(t.number, []);
      cues.get(t.number).push({ start: startSec, end: startSec + (durSec || 4), raw: text, guess: durSec == null });
    };

    const block = async (sz, durTicks) => {
      const begin = pos;
      await ensure(Math.min(sz, 8));
      const b = at(0);
      let l = 1;
      while (l <= 8 && !(b & (0x80 >> (l - 1)))) l++;
      let tn = b & (0xff >> l);
      for (let i = 1; i < l; i++) tn = tn * 256 + at(i);
      const t = tracks.get(tn);
      if (textTrack(t)) {
        const data = await readBytes(sz);
        const rel = (data[l] << 8) | data[l + 1];
        const relTc = rel & 0x8000 ? rel - 0x10000 : rel;
        if (!(data[l + 2] & 0x06)) {
          await decode(t, data.subarray(l + 3), ((clusterTc + relTc) * scale) / 1e9, durTicks != null ? (durTicks * scale) / 1e9 : null);
        }
      }
      pos = begin + sz;
    };

    const readTrack = async (end) => {
      const t = { type: 0, number: 0, codec: '', lang: 'eng', ietf: '', name: '', def: true, forced: false, comp: null };
      while (pos < end) {
        const c = await readHeader();
        if (!c || c.size < 0) break;
        const cEnd = c.start + c.size;
        if (c.size > 65536) { pos = cEnd; continue; }
        const v = await readBytes(c.size);
        const str = () => td.decode(v).replace(/\0+$/, '');
        if (c.id === TNUM) t.number = uint(v);
        else if (c.id === TTYPE) t.type = uint(v);
        else if (c.id === CODEC) t.codec = str();
        else if (c.id === LANG) t.lang = str();
        else if (c.id === LANGIETF) t.ietf = str();
        else if (c.id === NAME) t.name = str();
        else if (c.id === DEF) t.def = !!uint(v);
        else if (c.id === FORCED) t.forced = !!uint(v);
        else if (c.id === ENCODINGS) {
          walk(v, (id1, b1) => {
            if (id1 !== 0x6240) return;
            walk(b1, (id2, b2) => {
              if (id2 !== 0x5034) return;
              const comp = { algo: 0, settings: new Uint8Array(0) };
              walk(b2, (id3, b3) => {
                if (id3 === 0x4254) comp.algo = uint(b3);
                else if (id3 === 0x4255) comp.settings = b3.slice();
              });
              t.comp = comp;
            });
          });
        }
        pos = cEnd;
      }
      tracks.set(t.number, t);
    };

    const cluster = async (h, parentEnd) => {
      if (![...tracks.values()].some(textTrack)) throw DONE;
      const stop = h.size < 0 ? parentEnd : h.start + h.size;
      clusterTc = 0;
      while (pos < stop && pos < size) {
        const c = await readHeader();
        if (!c) throw DONE;
        if (TOP.has(c.id)) { pos = c.head; return; }
        const cEnd = c.size < 0 ? stop : c.start + c.size;
        if (c.id === TIMECODE) clusterTc = uint(await readBytes(c.size));
        else if (c.id === SIMPLE) await block(c.size, null);
        else if (c.id === GROUP) {
          let dur = null, bPos = -1, bSize = 0;
          while (pos < cEnd) {
            const g = await readHeader();
            if (!g || g.size < 0) break;
            if (g.id === DURATION) dur = uint(await readBytes(g.size));
            else if (g.id === BLOCK) { bPos = g.start; bSize = g.size; }
            pos = g.start + g.size;
          }
          if (bPos >= 0) { pos = bPos; await block(bSize, dur); }
        }
        pos = cEnd;
        if (pos - lastProgress > 48 * 1024 * 1024) {
          lastProgress = pos;
          self.postMessage({ type: 'progress', value: pos / size });
        }
      }
    };

    const parse = async (end, depth) => {
      while (pos < end && pos < size) {
        const h = await readHeader();
        if (!h) throw DONE;
        const elEnd = h.size < 0 ? end : h.start + h.size;
        if (h.id === SEGMENT && depth === 0) await parse(h.size < 0 ? size : elEnd, 1);
        else if ((h.id === INFO || h.id === TRACKS) && depth === 1) await parse(elEnd, 2);
        else if (h.id === TRACK && depth === 2) await readTrack(elEnd);
        else if (h.id === TCSCALE && depth === 2) scale = uint(await readBytes(h.size)) || 1e6;
        else if (h.id === CLUSTER && depth === 1) await cluster(h, end);
        else if (h.size < 0) throw DONE;
        else pos = elEnd;
        if (h.size >= 0 && h.id !== CLUSTER && pos < elEnd) pos = elEnd;
      }
    };

    try {
      await parse(size, 0);
      self.postMessage({ type: 'done', tracks: result() });
    } catch (err) {
      if (err === DONE) self.postMessage({ type: 'done', tracks: result() });
      else self.postMessage({ type: 'error', message: String((err && err.message) || err), tracks: result() });
    }
  };
}

export function extractMkvSubtitles(file, onProgress) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob(['(' + mkvWorker.toString() + ')()'], { type: 'text/javascript' }));
    const w = new Worker(url);
    const finish = () => { w.terminate(); URL.revokeObjectURL(url); };
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'progress') { if (onProgress) onProgress(m.value); return; }
      finish();
      const tracks = (m.tracks || []).map((t) => {
        const list = t.cues.map((c) => ({ start: c.start, end: c.end, guess: c.guess, text: cleanText(c.raw) }))
          .filter((c) => c.text).sort((a, b) => a.start - b.start);
        for (let i = 0; i < list.length - 1; i++) {
          if (list[i].guess && list[i].end > list[i + 1].start) list[i].end = list[i + 1].start;
        }
        return { ...t, cues: list };
      });
      if (m.type === 'error' && !tracks.some((t) => t.cues.length)) reject(new Error(m.message));
      else resolve(tracks);
    };
    w.onerror = (e) => { finish(); reject(new Error(e.message || 'Subtitle reader failed')); };
    w.postMessage({ file });
  });
}

// English first, then non-forced, then default, then the longest track.
export function pickTrack(tracks) {
  const usable = tracks.filter((t) => /^S_TEXT\//.test(t.codec) && t.cues.length);
  const en = (t) => (/^en/i.test(t.ietf || t.lang || '') ? 1 : 0);
  usable.sort((a, b) => (en(b) - en(a)) || (a.forced - b.forced) || (b.def - a.def) || (b.cues.length - a.cues.length));
  return usable[0] || null;
}
