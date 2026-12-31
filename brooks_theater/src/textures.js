import * as THREE from 'three';
import { mulberry32 } from './util.js';

export const FONT = '"Fredoka", "Arial Rounded MT Bold", "Segoe UI", system-ui, sans-serif';
export const font = (weight, px) => `${weight} ${px}px ${FONT}`;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d', { willReadFrequently: false }) };
}

// Seamless (periodic) value-noise fBm in [0,1].
function fbmField(size, seed, octaves = 5, base = 4) {
  const out = new Float32Array(size * size);
  const rng = mulberry32(seed);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base << o;
    const grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i++) grid[i] = rng();
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cells;
      const y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
      const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells;
        const x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx);
        const c0 = x0 % cells, c1 = (x0 + 1) % cells;
        const a = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * sx;
        const b = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

export class Textures {
  constructor(renderer) {
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.cache = new Map();
    this._fields = new Map();
  }

  field(size) {
    let f = this._fields.get(size);
    if (!f) {
      f = fbmField(size, size === 512 ? 1337 : 4242, size === 512 ? 6 : 5, 4);
      this._fields.set(size, f);
    }
    return f;
  }

  get(name) {
    let t = this.cache.get(name);
    if (!t) {
      const fn = GEN[name] || (name.startsWith('poster') ? (T) => posterTexture(T, +name.slice(6)) : null) ||
        (name.startsWith('menu') ? (T) => menuTexture(T, +name.slice(4)) : null) ||
        (name.startsWith('doorNum:') ? (T) => doorNumTexture(T, name.slice(8)) : null);
      if (!fn) throw new Error('No texture ' + name);
      t = fn(this);
      this.cache.set(name, t);
    }
    return t;
  }

  finish(canvas, { repeat = true, srgb = true, mip = true } = {}) {
    const t = new THREE.CanvasTexture(canvas);
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.aniso;
    t.generateMipmaps = mip;
    t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  // Noise-modulated base color painted straight into ImageData.
  noisy(size, rgb, amount, { offset = 0, grain = 0, seed = 1, contrast = 1 } = {}) {
    const { c, g } = makeCanvas(size, size);
    const img = g.createImageData(size, size);
    const f = this.field(size);
    const rng = mulberry32(seed);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = ((y + offset) % size) * size + ((x + offset * 3) % size);
        const n = (f[idx] - 0.5) * 2 * contrast;
        const k = 1 + n * amount + (grain ? (rng() - 0.5) * grain : 0);
        const p = (y * size + x) * 4;
        d[p] = rgb[0] * k; d[p + 1] = rgb[1] * k; d[p + 2] = rgb[2] * k; d[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return { c, g };
  }
}

function wrapped(size, x, y, r, fn) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const xx = x + ox, yy = y + oy;
      if (xx + r < 0 || xx - r > size || yy + r < 0 || yy - r > size) continue;
      fn(xx, yy);
    }
  }
}

function star(g, x, y, r, points, inner, rot) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points;
    const rr = i % 2 === 0 ? r : r * inner;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

function speckle(g, size, n, rng, colorFn, rMax = 1.5) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colorFn(rng);
    const r = 0.5 + rng() * rMax;
    g.fillRect(rng() * size, rng() * size, r, r);
  }
}

const GEN = {
  asphalt(T) {
    const { c, g } = T.noisy(512, [62, 63, 66], 0.22, { grain: 0.14, seed: 3 });
    const rng = mulberry32(11);
    speckle(g, 512, 9000, rng, (r) => (r() < 0.5 ? 'rgba(150,150,150,0.5)' : 'rgba(20,20,22,0.55)'), 1.6);
    g.strokeStyle = 'rgba(25,25,27,0.45)';
    g.lineWidth = 1.2;
    for (let k = 0; k < 6; k++) {
      let x = rng() * 512, y = rng() * 512;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 18; s++) { x += (rng() - 0.5) * 26; y += (rng() - 0.3) * 18; g.lineTo(x, y); }
      g.stroke();
    }
    return T.finish(c);
  },
  concrete(T) {
    const { c, g } = T.noisy(256, [176, 172, 164], 0.16, { grain: 0.06, seed: 5, offset: 37 });
    g.fillStyle = 'rgba(70,66,60,0.55)';
    g.fillRect(0, 0, 256, 2);
    g.fillRect(0, 0, 2, 256);
    return T.finish(c);
  },
  pavers(T) {
    const { c, g } = makeCanvas(512, 512);
    const rng = mulberry32(7);
    g.fillStyle = '#9d8f7a';
    g.fillRect(0, 0, 512, 512);
    const cols = ['#b98b6a', '#c69a76', '#a77a5b', '#cfa98a', '#b38463', '#9c7056'];
    const bw = 64, bh = 32;
    for (let row = 0; row < 16; row++) {
      const off = (row % 2) * (bw / 2);
      for (let col = -1; col < 9; col++) {
        const x = col * bw + off, y = row * bh;
        g.fillStyle = cols[Math.floor(rng() * cols.length)];
        g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(x + 2, y + 2, bw - 4, 4);
      }
    }
    const f = T.field(512);
    const img = g.getImageData(0, 0, 512, 512);
    for (let i = 0; i < 512 * 512; i++) {
      const k = 0.86 + f[i] * 0.28;
      img.data[i * 4] *= k; img.data[i * 4 + 1] *= k; img.data[i * 4 + 2] *= k;
    }
    g.putImageData(img, 0, 0);
    return T.finish(c);
  },
  stucco(T) {
    const { c } = T.noisy(256, [226, 212, 186], 0.1, { grain: 0.08, seed: 9, offset: 71 });
    return T.finish(c);
  },
  stuccoBlue(T) {
    const { c } = T.noisy(256, [52, 92, 170], 0.1, { grain: 0.06, seed: 19, offset: 13 });
    return T.finish(c);
  },
  stone(T) {
    const { c, g } = makeCanvas(512, 512);
    const rng = mulberry32(21);
    g.fillStyle = '#3a302a';
    g.fillRect(0, 0, 512, 512);
    const pal = [[156, 126, 96], [176, 154, 124], [128, 106, 86], [190, 170, 140], [116, 100, 90], [160, 140, 116], [140, 112, 84]];
    let y = 0;
    const rows = [];
    while (y < 512) {
      let h = 18 + Math.floor(rng() * 24);
      if (512 - (y + h) < 18) h = 512 - y;
      rows.push([y, h]);
      y += h;
    }
    for (const [ry, rh] of rows) {
      let x = -Math.floor(rng() * 60);
      while (x < 512) {
        const w = 40 + Math.floor(rng() * 110);
        const p = pal[Math.floor(rng() * pal.length)];
        const j = 0.85 + rng() * 0.3;
        g.fillStyle = `rgb(${p[0] * j},${p[1] * j},${p[2] * j})`;
        const draw = (xx) => {
          g.beginPath();
          g.roundRect(xx + 2, ry + 2, w - 4, rh - 4, 4);
          g.fill();
        };
        draw(x);
        if (x + w > 512) draw(x - 512);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(x + 3, ry + 3, w - 6, 3);
        x += w;
      }
    }
    const f = T.field(512);
    const img = g.getImageData(0, 0, 512, 512);
    for (let i = 0; i < 512 * 512; i++) {
      const k = 0.8 + f[(i + 9000) % (512 * 512)] * 0.4;
      img.data[i * 4] *= k; img.data[i * 4 + 1] *= k; img.data[i * 4 + 2] *= k;
    }
    g.putImageData(img, 0, 0);
    return T.finish(c);
  },
  mosaic(T) {
    const { c, g } = makeCanvas(512, 512);
    const rng = mulberry32(31);
    g.fillStyle = '#d9d2c3';
    g.fillRect(0, 0, 512, 512);
    const pal = ['#25a6a6', '#1d5aa8', '#1f7f8c', '#e4ddd0', '#c4602f', '#d6a23a', '#2d86c9', '#146b75', '#3cbfb4'];
    const s = 16;
    for (let y = 0; y < 512; y += s) {
      for (let x = 0; x < 512; x += s) {
        const band = Math.sin((x + y * 0.6) / 70) > 0.6;
        g.fillStyle = band ? pal[4 + Math.floor(rng() * 2)] : pal[Math.floor(rng() * pal.length)];
        if (!band && rng() < 0.55) g.fillStyle = pal[[0, 1, 2, 6, 7, 8][Math.floor(rng() * 6)]];
        g.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);
      }
    }
    return T.finish(c);
  },
  brick(T) {
    const { c, g } = makeCanvas(256, 256);
    const rng = mulberry32(41);
    g.fillStyle = '#8f857a';
    g.fillRect(0, 0, 256, 256);
    const bw = 64, bh = 32;
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) * 32;
      for (let col = -1; col < 5; col++) {
        const r = 120 + rng() * 40, gg = 52 + rng() * 22, b = 40 + rng() * 16;
        g.fillStyle = `rgb(${r},${gg},${b})`;
        g.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
      }
    }
    return T.finish(c);
  },
  starCarpet(T) {
    const { c, g } = T.noisy(512, [22, 24, 62], 0.18, { grain: 0.1, seed: 51, offset: 101 });
    const rng = mulberry32(53);
    const cols = ['#24d0e8', '#ff4fa8', '#ffd23a', '#ff8a2a', '#8f6bff', '#52e06a'];
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const x = rng() * 512, y = rng() * 512, r = 40 + rng() * 70, a0 = rng() * 6.28;
      g.strokeStyle = i % 2 ? 'rgba(120,90,220,0.55)' : 'rgba(40,140,220,0.45)';
      g.lineWidth = 3 + rng() * 3;
      wrapped(512, x, y, r + 6, (xx, yy) => { g.beginPath(); g.arc(xx, yy, r, a0, a0 + 1.2 + rng() * 1.2); g.stroke(); });
    }
    for (let i = 0; i < 70; i++) {
      const x = rng() * 512, y = rng() * 512, r = 6 + rng() * 10, col = cols[Math.floor(rng() * cols.length)], rot = rng() * 6.28;
      g.fillStyle = col;
      wrapped(512, x, y, r, (xx, yy) => star(g, xx, yy, r, rng() < 0.5 ? 4 : 5, 0.42, rot));
    }
    for (let i = 0; i < 260; i++) {
      const x = rng() * 512, y = rng() * 512;
      g.fillStyle = cols[Math.floor(rng() * cols.length)];
      wrapped(512, x, y, 4, (xx, yy) => { g.beginPath(); g.arc(xx, yy, 1.2 + rng() * 2, 0, 6.28); g.fill(); });
    }
    return T.finish(c);
  },
  lobbyStone(T) {
    const { c, g } = T.noisy(512, [206, 190, 164], 0.12, { grain: 0.05, seed: 61, offset: 17 });
    const rng = mulberry32(63);
    g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      g.strokeStyle = rng() < 0.5 ? 'rgba(150,128,100,0.25)' : 'rgba(250,240,225,0.3)';
      g.lineWidth = 0.8 + rng() * 1.8;
      g.beginPath();
      let x = rng() * 512, y = rng() * 512;
      g.moveTo(x, y);
      for (let s = 0; s < 8; s++) { x += (rng() - 0.5) * 90; y += (rng() - 0.5) * 90; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = 'rgba(90,78,62,0.75)';
    g.fillRect(0, 0, 512, 3);
    g.fillRect(0, 255, 512, 2);
    g.fillRect(0, 0, 3, 512);
    g.fillRect(255, 0, 2, 512);
    return T.finish(c);
  },
  goldPlaster(T) {
    const { c, g } = T.noisy(512, [190, 140, 60], 0.24, { grain: 0.05, seed: 71, offset: 211, contrast: 1.2 });
    const rng = mulberry32(73);
    for (let i = 0; i < 40; i++) {
      const x = rng() * 512, y = rng() * 512, r = 30 + rng() * 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rng() < 0.5 ? 'rgba(255,220,140,0.14)' : 'rgba(110,70,20,0.12)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      wrapped(512, x, y, r, (xx, yy) => { g.save(); g.translate(xx - x, yy - y); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); });
    }
    return T.finish(c);
  },
  blackTile(T) {
    const { c, g } = makeCanvas(256, 256);
    g.fillStyle = '#4a4a50';
    g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) * 32;
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + off + 2, y = row * 32 + 2;
        const gr = g.createLinearGradient(x, y, x, y + 28);
        gr.addColorStop(0, '#2c2c31');
        gr.addColorStop(0.45, '#141416');
        gr.addColorStop(1, '#0c0c0e');
        g.fillStyle = gr;
        g.fillRect(x, y, 60, 28);
      }
    }
    return T.finish(c);
  },
  redFabric(T) {
    const { c, g } = T.noisy(256, [124, 20, 34], 0.12, { grain: 0.12, seed: 81, offset: 5 });
    const img = g.getImageData(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const w = ((x + y) % 4 < 2 ? 1.04 : 0.96) * (x % 32 < 2 ? 0.85 : 1);
        const p = (y * 256 + x) * 4;
        img.data[p] *= w; img.data[p + 1] *= w; img.data[p + 2] *= w;
      }
    }
    g.putImageData(img, 0, 0);
    return T.finish(c);
  },
  darkFabric(T) {
    const { c, g } = T.noisy(256, [34, 31, 38], 0.12, { grain: 0.14, seed: 83, offset: 50 });
    const img = g.getImageData(0, 0, 256, 256);
    for (let i = 0; i < 256 * 256; i++) {
      const w = ((i % 256) + Math.floor(i / 256)) % 4 < 2 ? 1.05 : 0.95;
      img.data[i * 4] *= w; img.data[i * 4 + 1] *= w; img.data[i * 4 + 2] *= w;
    }
    g.putImageData(img, 0, 0);
    return T.finish(c);
  },
  ceilingTile(T) {
    const { c, g } = T.noisy(256, [20, 20, 23], 0.1, { grain: 0.1, seed: 85, offset: 99 });
    g.fillStyle = '#34343a';
    g.fillRect(0, 0, 256, 3);
    g.fillRect(0, 0, 3, 256);
    return T.finish(c);
  },
  theaterCarpet(T) {
    const { c, g } = T.noisy(256, [44, 38, 42], 0.12, { grain: 0.12, seed: 87, offset: 123 });
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 32) {
        g.fillStyle = (x + y) % 64 === 0 ? 'rgba(130,30,50,0.55)' : 'rgba(40,70,140,0.45)';
        g.beginPath();
        g.moveTo(x + 16, y + 9); g.lineTo(x + 23, y + 16); g.lineTo(x + 16, y + 23); g.lineTo(x + 9, y + 16);
        g.fill();
      }
    }
    return T.finish(c);
  },
  leather(T) {
    const { c, g } = T.noisy(256, [52, 40, 36], 0.2, { grain: 0.18, seed: 89, offset: 61, contrast: 1.4 });
    g.strokeStyle = 'rgba(15,10,8,0.35)';
    g.lineWidth = 1;
    g.setLineDash([4, 3]);
    g.strokeRect(10, 10, 236, 236);
    return T.finish(c);
  },
  paint(T) {
    const { c } = T.noisy(256, [198, 168, 118], 0.08, { grain: 0.04, seed: 91, offset: 33 });
    return T.finish(c);
  },
  wainscot(T) {
    const { c, g } = T.noisy(256, [24, 24, 27], 0.12, { grain: 0.08, seed: 93, offset: 77 });
    g.fillStyle = 'rgba(80,80,90,0.5)';
    g.fillRect(0, 0, 2, 256);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(2, 0, 2, 256);
    return T.finish(c);
  },
  block(T) {
    const { c, g } = T.noisy(256, [128, 132, 138], 0.08, { grain: 0.1, seed: 95, offset: 140 });
    g.fillStyle = 'rgba(70,72,78,0.8)';
    for (let row = 0; row < 4; row++) {
      g.fillRect(0, row * 64, 256, 3);
      const off = (row % 2) * 64;
      g.fillRect(off, row * 64, 3, 64);
      g.fillRect(off + 128, row * 64, 3, 64);
    }
    return T.finish(c);
  },
  vinyl(T) {
    const { c, g } = T.noisy(256, [70, 72, 78], 0.1, { grain: 0.1, seed: 97, offset: 190 });
    speckle(g, 256, 900, mulberry32(98), (r) => (r() < 0.5 ? 'rgba(160,160,170,0.35)' : 'rgba(20,20,24,0.4)'));
    return T.finish(c);
  },
  metal(T) {
    const { c, g } = makeCanvas(256, 256);
    const rng = mulberry32(101);
    g.fillStyle = '#b4b8be';
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 160 + rng() * 60;
      g.fillStyle = `rgba(${v},${v + 3},${v + 8},0.5)`;
      g.fillRect(0, y, 256, 1);
    }
    return T.finish(c);
  },
  roof(T) {
    const { c, g } = T.noisy(256, [104, 104, 108], 0.14, { grain: 0.25, seed: 103, offset: 7 });
    speckle(g, 256, 1500, mulberry32(104), (r) => (r() < 0.5 ? 'rgba(180,180,180,0.4)' : 'rgba(40,40,40,0.4)'));
    return T.finish(c);
  },
  soil(T) {
    const { c, g } = T.noisy(256, [70, 52, 38], 0.25, { grain: 0.2, seed: 105, offset: 47 });
    speckle(g, 256, 700, mulberry32(106), (r) => (r() < 0.6 ? 'rgba(170,150,120,0.6)' : 'rgba(30,22,16,0.6)'), 3);
    return T.finish(c);
  },
  bark(T) {
    const { c, g } = T.noisy(256, [122, 96, 70], 0.2, { grain: 0.15, seed: 107, offset: 81 });
    for (let y = 0; y < 256; y += 16) {
      g.fillStyle = 'rgba(60,44,30,0.7)';
      g.fillRect(0, y, 256, 3);
      g.fillStyle = 'rgba(200,170,130,0.25)';
      g.fillRect(0, y + 3, 256, 2);
    }
    return T.finish(c);
  },
  counterTop(T) {
    const { c, g } = T.noisy(256, [206, 204, 200], 0.06, { grain: 0.05, seed: 109, offset: 29 });
    speckle(g, 256, 1400, mulberry32(110), (r) => (r() < 0.5 ? 'rgba(90,90,95,0.6)' : 'rgba(255,255,255,0.6)'), 1.2);
    return T.finish(c);
  },
  mat(T) {
    const { c, g } = T.noisy(256, [48, 48, 52], 0.1, { grain: 0.15, seed: 111, offset: 3 });
    for (let x = 0; x < 256; x += 8) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x, 0, 3, 256);
    }
    return T.finish(c);
  },
  lightPool(T) {
    const { c, g } = makeCanvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return T.finish(c, { repeat: false });
  },
  mountains(T) {
    const { c, g } = makeCanvas(2048, 128);
    const rng = mulberry32(121);
    const layer = (base, amp, color, seed) => {
      const r = mulberry32(seed);
      const pts = [];
      for (let i = 0; i <= 64; i++) pts.push(base - r() * amp - Math.sin(i / 3 + seed) * amp * 0.3);
      pts[64] = pts[0];
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, 128);
      for (let i = 0; i <= 64; i++) g.lineTo((i / 64) * 2048, pts[i]);
      g.lineTo(2048, 128);
      g.fill();
    };
    layer(80, 60, '#3b2f5c', 7);
    layer(100, 40, '#2a2445', 13);
    void rng;
    return T.finish(c, { repeat: true });
  }
};

// ---------- signs and printed graphics (unit UVs) ----------

function neonText(g, text, x, y, px, color, { weight = 700, glow = 18, outline = '#ffffff', fill = null, align = 'center' } = {}) {
  g.font = font(weight, px);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.save();
  g.shadowColor = color;
  g.shadowBlur = glow;
  g.lineJoin = 'round';
  g.strokeStyle = color;
  g.lineWidth = Math.max(4, px * 0.12);
  g.strokeText(text, x, y);
  g.restore();
  g.fillStyle = fill || color;
  g.fillText(text, x, y);
  if (outline) {
    g.lineWidth = Math.max(1.5, px * 0.03);
    g.strokeStyle = outline;
    g.strokeText(text, x, y);
  }
}

function fitText(g, text, maxW, px, weight = 700) {
  let size = px;
  g.font = font(weight, size);
  while (g.measureText(text).width > maxW && size > 10) {
    size -= 2;
    g.font = font(weight, size);
  }
  return size;
}

export function signTexture(T, w, h, draw, opts) {
  const { c, g } = makeCanvas(w, h);
  draw(g, w, h);
  return T.finish(c, { repeat: false, ...(opts || {}) });
}

Object.assign(GEN, {
  atcRoof(T) {
    return signTexture(T, 1024, 400, (g) => {
      g.clearRect(0, 0, 1024, 400);
      g.font = font(700, 330);
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.lineJoin = 'round';
      g.lineWidth = 34;
      g.strokeStyle = '#ffffff';
      g.save();
      g.shadowColor = 'rgba(255,255,255,0.9)';
      g.shadowBlur = 24;
      g.strokeText('ATC', 512, 340);
      g.restore();
      g.lineWidth = 14;
      g.strokeStyle = '#5a0a12';
      g.strokeText('ATC', 512, 340);
      const gr = g.createLinearGradient(0, 60, 0, 340);
      gr.addColorStop(0, '#ff5a4f');
      gr.addColorStop(1, '#c4141f');
      g.fillStyle = gr;
      g.fillText('ATC', 512, 340);
    });
  },
  atcTower(T) {
    return signTexture(T, 256, 1024, (g) => {
      g.fillStyle = '#16131c';
      g.fillRect(0, 0, 256, 1024);
      const letters = ['A', 'T', 'C'];
      letters.forEach((ch, i) => neonText(g, ch, 128, 190 + i * 300, 230, '#ff3b3b', { glow: 30 }));
    });
  },
  bigScreen(T) {
    return signTexture(T, 1024, 288, (g) => {
      const gr = g.createLinearGradient(0, 0, 1024, 288);
      gr.addColorStop(0, '#0b1b4a');
      gr.addColorStop(0.5, '#15246b');
      gr.addColorStop(1, '#2a0d3f');
      g.fillStyle = gr;
      g.fillRect(0, 0, 1024, 288);
      const rng = mulberry32(5);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(255,255,255,${0.2 + rng() * 0.6})`;
        g.beginPath();
        g.arc(rng() * 1024, rng() * 288, rng() * 1.8 + 0.4, 0, 6.28);
        g.fill();
      }
      neonText(g, 'ATC', 512, 118, 150, '#ff2e3a', { glow: 26 });
      g.font = font(600, 40);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.fillText('AMERICAN THEATRE COMPANY', 512, 232);
      g.fillStyle = '#ffcc33';
      g.fillRect(262, 256, 500, 4);
    });
  },
  hallE(T) { return hallSign(T, 'THEATRES 1 – 8', '›', '#33a8ff'); },
  hallW(T) { return hallSign(T, 'THEATRES 9 – 14', '‹', '#33a8ff'); },
  galleryW(T) {
    return signTexture(T, 1024, 160, (g) => {
      g.fillStyle = '#101018';
      g.fillRect(0, 0, 1024, 160);
      neonText(g, 'POSTER GALLERY', 512, 82, 78, '#ff4d6d', { glow: 16 });
    });
  },
  door1(T) {
    return signTexture(T, 256, 256, (g) => {
      g.fillStyle = '#0d0d12';
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#2f8cff';
      g.lineWidth = 8;
      g.strokeRect(14, 14, 228, 228);
      neonText(g, '1', 128, 136, 190, '#ff3344', { glow: 24 });
    });
  },
  projSign(T) {
    return signTexture(T, 512, 160, (g) => {
      g.fillStyle = '#111118';
      g.fillRect(0, 0, 512, 160);
      g.fillStyle = '#ffffff';
      g.font = font(700, 54);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('PROJECTION', 256, 62);
      g.font = font(500, 30);
      g.fillStyle = '#ffcc33';
      g.fillText('STAFF ONLY', 256, 118);
    });
  },
  exit(T) {
    return signTexture(T, 256, 112, (g) => {
      g.fillStyle = '#0a2a12';
      g.fillRect(0, 0, 256, 112);
      g.fillStyle = '#6bff8a';
      g.font = '800 70px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('EXIT', 128, 60);
    });
  },
  tickets(T) {
    return signTexture(T, 512, 128, (g) => {
      g.fillStyle = '#14141c';
      g.fillRect(0, 0, 512, 128);
      neonText(g, 'TICKETS', 256, 68, 76, '#ffcc33', { glow: 14 });
    });
  },
  thanks(T) {
    return signTexture(T, 1024, 128, (g) => {
      g.fillStyle = '#0f0f16';
      g.fillRect(0, 0, 1024, 128);
      neonText(g, 'THANK YOU FOR VISITING ATC', 512, 68, 64, '#2f9bff', { glow: 14 });
    });
  },
  kiosk(T) {
    return signTexture(T, 256, 384, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 384);
      gr.addColorStop(0, '#1b2d6b');
      gr.addColorStop(1, '#0b1236');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 384);
      neonText(g, 'ATC', 128, 70, 64, '#ff3344', { glow: 10 });
      g.fillStyle = '#ffffff';
      g.font = font(600, 26);
      g.textAlign = 'center';
      g.fillText('BUY TICKETS', 128, 150);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = ['#ffcc33', '#33d1ff', '#ff5fa2'][i];
        g.beginPath();
        g.roundRect(34, 190 + i * 58, 188, 42, 10);
        g.fill();
      }
    });
  },
  arcade(T) {
    return signTexture(T, 256, 256, (g) => {
      g.fillStyle = '#05051a';
      g.fillRect(0, 0, 256, 256);
      const rng = mulberry32(17);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = ['#ff3366', '#33ff99', '#ffee33', '#33ccff'][i % 4];
        g.fillRect(Math.floor(rng() * 16) * 16, Math.floor(rng() * 12) * 16, 12, 12);
      }
      g.fillStyle = '#ffffff';
      g.font = font(700, 30);
      g.textAlign = 'center';
      g.fillText('HIGH SCORE', 128, 232);
    });
  },
  arcadeMarquee(T) {
    return signTexture(T, 256, 64, (g) => {
      g.fillStyle = '#220a33';
      g.fillRect(0, 0, 256, 64);
      neonText(g, 'STAR RACER', 128, 34, 36, '#ff9933', { glow: 8 });
    });
  },
  comingSoon(T) {
    return signTexture(T, 256, 96, (g) => {
      g.fillStyle = '#111';
      g.fillRect(0, 0, 256, 96);
      neonText(g, 'COMING SOON', 128, 50, 38, '#ffcc33', { glow: 8 });
    });
  }
});

function hallSign(T, text, arrow, color) {
  return signTexture(T, 1024, 192, (g) => {
    g.fillStyle = '#0e0f19';
    g.fillRect(0, 0, 1024, 192);
    g.strokeStyle = color;
    g.lineWidth = 6;
    g.strokeRect(10, 10, 1004, 172);
    neonText(g, text, 512, 98, 92, '#ffffff', { glow: 10, outline: null });
    g.fillStyle = color;
    g.font = font(700, 120);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(arrow, arrow === '›' ? 940 : 84, 92);
  });
}

const POSTERS = [
  { t: 'STARFALL RUN', tag: 'ONE NIGHT. ONE CHANCE.', a: '#0b1240', b: '#5a1e8c', m: 'planet' },
  { t: 'DESERT GHOSTS', tag: 'THE HEAT NEVER SLEEPS.', a: '#ff7a2f', b: '#5a1030', m: 'cactus' },
  { t: 'THE LAST LIGHTHOUSE', tag: 'KEEP THE LIGHT BURNING.', a: '#0d2a4a', b: '#1d6f7a', m: 'lighthouse' },
  { t: 'POPCORN HEIST', tag: 'GRAB A BUCKET.', a: '#ffd23a', b: '#d8262c', m: 'popcorn' },
  { t: 'NEON CITY NIGHTS', tag: 'THE CITY GLOWS TONIGHT.', a: '#12052e', b: '#e02bb0', m: 'city' },
  { t: 'IRON CANYON', tag: 'RIDE OR RUST.', a: '#b3471c', b: '#3b1608', m: 'canyon' },
  { t: 'COMET KIDS', tag: 'SUMMER JUST GOT COSMIC.', a: '#56b6ff', b: '#1c3fa8', m: 'comet' },
  { t: 'MONSOON', tag: 'THE STORM IS COMING.', a: '#2b2f3a', b: '#56607a', m: 'storm' },
  { t: 'OCEAN ECHO', tag: 'LISTEN TO THE DEEP.', a: '#031b3d', b: '#0a6c9c', m: 'whale' },
  { t: 'SAGUARO SUNRISE', tag: 'EVERY DAY IS NEW.', a: '#ffb36b', b: '#ff6f8a', m: 'sunrise' },
  { t: 'MIDNIGHT MATINEE', tag: 'SOME SHOWS NEVER END.', a: '#0a0a0a', b: '#7a0d16', m: 'reel' },
  { t: 'GALAXY DINER', tag: 'OUT OF THIS WORLD FRIES.', a: '#1b0a40', b: '#18a6a0', m: 'diner' }
];
export const POSTER_COUNT = POSTERS.length;

function posterTexture(T, i) {
  const P = POSTERS[i % POSTERS.length];
  const rng = mulberry32(900 + i);
  return signTexture(T, 256, 384, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 384);
    gr.addColorStop(0, P.a);
    gr.addColorStop(1, P.b);
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 384);
    g.save();
    switch (P.m) {
      case 'planet': {
        for (let k = 0; k < 60; k++) { g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(rng() * 256, rng() * 250, 1.5, 1.5); }
        const pg = g.createRadialGradient(150, 150, 10, 128, 170, 90);
        pg.addColorStop(0, '#ffb36b'); pg.addColorStop(1, '#7a1e5c');
        g.fillStyle = pg; g.beginPath(); g.arc(128, 170, 80, 0, 6.28); g.fill();
        g.strokeStyle = 'rgba(255,220,180,0.8)'; g.lineWidth = 4; g.beginPath(); g.ellipse(128, 170, 120, 26, -0.3, 0, 6.28); g.stroke();
        break;
      }
      case 'cactus': {
        g.fillStyle = '#ffd36b'; g.beginPath(); g.arc(128, 200, 70, 0, 6.28); g.fill();
        g.fillStyle = '#2a0b1a';
        g.fillRect(0, 260, 256, 124);
        for (const [x, h] of [[60, 120], [180, 90]]) {
          g.fillRect(x - 9, 260 - h, 18, h);
          g.fillRect(x - 34, 260 - h * 0.6, 12, 30); g.fillRect(x - 34, 260 - h * 0.6 + 20, 30, 10);
          g.fillRect(x + 22, 260 - h * 0.8, 12, 30); g.fillRect(x + 5, 260 - h * 0.8 + 20, 30, 10);
        }
        break;
      }
      case 'lighthouse': {
        g.fillStyle = 'rgba(255,240,180,0.25)'; g.beginPath(); g.moveTo(140, 120); g.lineTo(256, 60); g.lineTo(256, 180); g.fill();
        g.fillStyle = '#e8e2d0'; g.beginPath(); g.moveTo(118, 280); g.lineTo(162, 280); g.lineTo(150, 130); g.lineTo(130, 130); g.fill();
        g.fillStyle = '#c03030'; g.fillRect(124, 180, 32, 14); g.fillRect(121, 230, 38, 14);
        g.fillStyle = '#ffe680'; g.fillRect(130, 112, 20, 18);
        g.fillStyle = '#04121f'; g.fillRect(0, 280, 256, 104);
        break;
      }
      case 'popcorn': {
        g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(78, 140); g.lineTo(178, 140); g.lineTo(162, 300); g.lineTo(94, 300); g.fill();
        g.fillStyle = '#d8262c'; for (let k = 0; k < 4; k++) g.fillRect(84 + k * 26, 140, 12, 160);
        g.fillStyle = '#fff3c4'; for (let k = 0; k < 26; k++) { g.beginPath(); g.arc(85 + rng() * 86, 105 + rng() * 40, 10 + rng() * 6, 0, 6.28); g.fill(); }
        break;
      }
      case 'city': {
        for (let k = 0; k < 14; k++) {
          const w = 14 + rng() * 22, h = 60 + rng() * 150, x = k * 19 - 5;
          g.fillStyle = '#0a0320'; g.fillRect(x, 300 - h, w, h);
          g.fillStyle = rng() < 0.5 ? '#ff3fd0' : '#29e3ff';
          for (let y = 300 - h + 8; y < 290; y += 12) if (rng() < 0.6) g.fillRect(x + 4, y, 4, 5);
        }
        g.fillStyle = '#0a0320'; g.fillRect(0, 300, 256, 84);
        break;
      }
      case 'canyon': {
        g.fillStyle = '#ffcf6b'; g.beginPath(); g.arc(128, 150, 40, 0, 6.28); g.fill();
        g.fillStyle = '#5a1f0b'; g.beginPath(); g.moveTo(0, 384); g.lineTo(0, 120); g.lineTo(70, 160); g.lineTo(90, 384); g.fill();
        g.beginPath(); g.moveTo(256, 384); g.lineTo(256, 100); g.lineTo(170, 170); g.lineTo(160, 384); g.fill();
        break;
      }
      case 'comet': {
        const cg = g.createLinearGradient(40, 60, 200, 200);
        cg.addColorStop(0, 'rgba(255,255,255,0)'); cg.addColorStop(1, 'rgba(255,255,255,0.95)');
        g.strokeStyle = cg; g.lineWidth = 16; g.lineCap = 'round'; g.beginPath(); g.moveTo(40, 60); g.lineTo(190, 190); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(192, 192, 14, 0, 6.28); g.fill();
        g.fillStyle = '#123a1c'; g.beginPath(); g.ellipse(128, 384, 200, 90, 0, 0, 6.28); g.fill();
        break;
      }
      case 'storm': {
        g.fillStyle = '#1a1d26'; for (let k = 0; k < 8; k++) { g.beginPath(); g.arc(rng() * 256, 60 + rng() * 80, 40 + rng() * 30, 0, 6.28); g.fill(); }
        g.strokeStyle = '#e9f0ff'; g.lineWidth = 5; g.beginPath(); g.moveTo(140, 120); g.lineTo(118, 200); g.lineTo(146, 200); g.lineTo(110, 300); g.stroke();
        break;
      }
      case 'whale': {
        g.fillStyle = 'rgba(255,255,255,0.15)'; for (let k = 0; k < 20; k++) { g.beginPath(); g.arc(rng() * 256, rng() * 384, 2 + rng() * 5, 0, 6.28); g.fill(); }
        g.fillStyle = '#021022'; g.beginPath(); g.ellipse(120, 210, 90, 34, -0.2, 0, 6.28); g.fill();
        g.beginPath(); g.moveTo(200, 180); g.lineTo(245, 150); g.lineTo(236, 200); g.fill();
        break;
      }
      case 'sunrise': {
        g.fillStyle = '#fff1b3'; g.beginPath(); g.arc(128, 250, 70, 3.14, 6.28); g.fill();
        g.fillStyle = '#4a2a3a'; g.fillRect(0, 250, 256, 134);
        g.fillStyle = '#2b5a35'; g.fillRect(118, 140, 20, 110); g.fillRect(92, 175, 12, 40); g.fillRect(92, 205, 30, 10); g.fillRect(152, 160, 12, 40); g.fillRect(136, 190, 28, 10);
        break;
      }
      case 'reel': {
        g.strokeStyle = '#d9d9d9'; g.lineWidth = 10; g.beginPath(); g.arc(128, 180, 80, 0, 6.28); g.stroke();
        g.fillStyle = '#d9d9d9'; for (let k = 0; k < 6; k++) { const a = k * 1.047; g.beginPath(); g.arc(128 + Math.cos(a) * 45, 180 + Math.sin(a) * 45, 16, 0, 6.28); g.fill(); }
        g.beginPath(); g.arc(128, 180, 12, 0, 6.28); g.fill();
        break;
      }
      case 'diner': {
        g.fillStyle = '#ff4fa8'; g.beginPath(); g.roundRect(40, 160, 176, 90, 30); g.fill();
        g.fillStyle = '#ffe14d'; g.fillRect(56, 186, 144, 20);
        g.fillStyle = '#0b0420'; g.fillRect(0, 280, 256, 104);
        g.fillStyle = '#ffffff'; for (let k = 0; k < 40; k++) g.fillRect(rng() * 256, rng() * 150, 1.5, 1.5);
        break;
      }
    }
    g.restore();
    // Title block.
    const lines = P.t.split(' ');
    let l1 = P.t, l2 = '';
    if (P.t.length > 11 && lines.length > 1) {
      const mid = Math.ceil(lines.length / 2);
      l1 = lines.slice(0, mid).join(' ');
      l2 = lines.slice(mid).join(' ');
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const s1 = fitText(g, l1, 230, 46);
    g.lineJoin = 'round';
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(l1, 128, l2 ? 40 : 54);
    g.fillStyle = '#ffffff';
    g.fillText(l1, 128, l2 ? 40 : 54);
    if (l2) {
      g.font = font(700, fitText(g, l2, 230, s1));
      g.strokeText(l2, 128, 84);
      g.fillText(l2, 128, 84);
    }
    g.font = font(500, 15);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillText(P.tag, 128, 326);
    g.fillStyle = 'rgba(255,255,255,0.45)';
    for (let k = 0; k < 3; k++) g.fillRect(36 + k * 6, 346 + k * 8, 184 - k * 12, 3);
    g.font = font(700, 13);
    g.fillStyle = '#ffcc33';
    g.fillText(i % 3 === 0 ? 'COMING SOON' : 'NOW SHOWING', 128, 374);
  });
}

const MENUS = [
  { h: 'POPCORN', items: [['Small', '7.50'], ['Medium', '8.75'], ['Large', '9.75'], ['Large refill', '1.00'], ['Butter topping', 'FREE']] },
  { h: 'DRINKS', items: [['Small', '5.75'], ['Medium', '6.50'], ['Large', '7.25'], ['Frozen slush', '6.25'], ['Bottled water', '4.00']] },
  { h: 'COMBOS', items: [['#1 Lg corn + 2 drinks', '19.99'], ['#2 Md corn + drink', '13.49'], ['#3 Kids pack', '8.99'], ['Loyalty cup', '4.25'], ['Add candy', '3.50']] },
  { h: 'HOT FOOD', items: [['Hot dog', '6.75'], ['Nachos', '7.50'], ['Pretzel bites', '7.25'], ['Chicken tenders', '9.50'], ['Personal pizza', '10.00']] },
  { h: 'CANDY', items: [['Theater box', '5.50'], ['Chocolate bites', '5.25'], ['Sour gummies', '5.25'], ['Licorice', '5.00'], ['Mints', '4.25']] }
];

function menuTexture(T, i) {
  const M = MENUS[i % MENUS.length];
  return signTexture(T, 512, 320, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 320);
    gr.addColorStop(0, '#0d1230');
    gr.addColorStop(1, '#05060f');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 320);
    g.fillStyle = ['#d8262c', '#1d8fe0', '#ffb400', '#e0561d', '#a43ad8'][i % 5];
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#ffffff';
    g.font = font(700, 44);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(M.h, 256, 34);
    g.font = font(500, 28);
    M.items.forEach(([name, price], k) => {
      const y = 98 + k * 46;
      g.textAlign = 'left';
      g.fillStyle = '#f2f2f2';
      g.fillText(name, 26, y);
      g.textAlign = 'right';
      g.fillStyle = '#ffcc33';
      g.fillText(price === 'FREE' ? 'FREE' : '$' + price, 488, y);
    });
  });
}

function doorNumTexture(T, label) {
  const range = label.length > 2;
  return signTexture(T, 512, 256, (g) => {
    g.fillStyle = '#0d0d12';
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#2f8cff';
    g.lineWidth = 8;
    g.strokeRect(12, 12, 488, 232);
    g.fillStyle = '#c9d3e6';
    g.font = font(600, 40);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(range ? 'THEATRES' : 'THEATRE', 256, 62);
    neonText(g, label, 256, 160, range ? 104 : 140, '#ff3344', { glow: 20 });
  });
}

export { makeCanvas, neonText, fitText };
