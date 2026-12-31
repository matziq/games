import * as THREE from 'three';
import { smoothstep } from './util.js';

// Builds the static world. Every surface is emitted in world space, then merged into one
// mesh per (zone, material) pair so the whole building draws with very few draw calls.
// Interior lighting is baked into vertex colors once at load (no per-frame light loops).

const FACE_DEFS = {
  px: (a, b) => ({ o: [b[0], a[1], b[2]], U: [0, 0, -(b[2] - a[2])], V: [0, b[1] - a[1], 0] }),
  nx: (a, b) => ({ o: [a[0], a[1], a[2]], U: [0, 0, b[2] - a[2]], V: [0, b[1] - a[1], 0] }),
  py: (a, b) => ({ o: [a[0], b[1], b[2]], U: [b[0] - a[0], 0, 0], V: [0, 0, -(b[2] - a[2])] }),
  ny: (a, b) => ({ o: [a[0], a[1], a[2]], U: [b[0] - a[0], 0, 0], V: [0, 0, b[2] - a[2]] }),
  pz: (a, b) => ({ o: [a[0], a[1], b[2]], U: [b[0] - a[0], 0, 0], V: [0, b[1] - a[1], 0] }),
  nz: (a, b) => ({ o: [b[0], a[1], a[2]], U: [-(b[0] - a[0]), 0, 0], V: [0, b[1] - a[1], 0] })
};
const ALL_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

function len3(v) { return Math.hypot(v[0], v[1], v[2]); }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

class Piece {
  constructor(n) {
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2);
    this.n = 0;
  }
}

export class WorldBuilder {
  constructor(textures) {
    this.tex = textures;
    this.defs = new Map();
    this.materials = new Map();
    this.batches = new Map();
    this.zones = new Map();
    this.groups = new Map();
    this.colliders = [];
    this.floors = [];
    this.dimMaterials = [];
    this._capture = null;
  }

  group(name) {
    let g = this.groups.get(name);
    if (!g) {
      g = new THREE.Group();
      g.name = name;
      this.groups.set(name, g);
    }
    return g;
  }

  zone(name) {
    let z = this.zones.get(name);
    if (!z) {
      z = { ambient: [0.3, 0.3, 0.3], lights: [], rooms: [], groundAO: null };
      this.zones.set(name, z);
    }
    return z;
  }

  ambient(zone, rgb) { this.zone(zone).ambient = rgb; }
  room(zone, x0, y0, z0, x1, y1, z1) { this.zone(zone).rooms.push({ x0, y0, z0, x1, y1, z1 }); }

  // Baked point/spot light. color is linear RGB; range is where the light fades to zero.
  light(zone, o) {
    const L = {
      p: o.p, c: o.c || [1, 0.9, 0.8], i: o.i ?? 1, range: o.range ?? 10, r0: o.r0 ?? 3,
      wrap: o.wrap ?? 0.15, dir: null, cosIn: 1, cosOut: 1
    };
    if (o.dir) {
      const d = o.dir, l = len3(d);
      L.dir = [d[0] / l, d[1] / l, d[2] / l];
      L.cosIn = Math.cos(o.inner ?? 0.5);
      L.cosOut = Math.cos(o.outer ?? 0.9);
    }
    this.zone(zone).lights.push(L);
  }

  defineMaterial(key, def) { this.defs.set(key, def); }

  material(key) {
    let m = this.materials.get(key);
    if (m) return m;
    const d = this.defs.get(key);
    if (!d) throw new Error('Unknown material ' + key);
    const map = d.map ? this.tex.get(d.map) : null;
    const color = d.color ?? 0xffffff;
    switch (d.kind) {
      case 'baked':
        m = new THREE.MeshBasicMaterial({ map, color, vertexColors: true });
        break;
      case 'lit':
        m = new THREE.MeshLambertMaterial({ map, color, vertexColors: true });
        break;
      case 'glow':
        m = new THREE.MeshBasicMaterial({ map, color, transparent: !!d.transparent, alphaTest: d.alphaTest || 0 });
        break;
      case 'glass':
        m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: d.opacity ?? 0.2, depthWrite: false });
        break;
      case 'add':
        m = new THREE.MeshBasicMaterial({ map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        break;
      default:
        throw new Error('Bad material kind ' + d.kind);
    }
    if (d.side === 'double') m.side = THREE.DoubleSide;
    if (d.polygonOffset) {
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -d.polygonOffset;
    }
    m.fog = d.fog !== false;
    if (d.dim) {
      m.userData.baseColor = m.color.clone();
      m.userData.dim = d.dim;
      m.userData.dimFloor = d.dimFloor ?? 0.04;
      this.dimMaterials.push(m);
    }
    m.name = key;
    this.materials.set(key, m);
    return m;
  }

  // ---- primitive emitters (world space) ----

  _emit(zone, matKey, piece, opts) {
    const def = this.defs.get(matKey);
    if (!def) throw new Error('Unknown material ' + matKey);
    const item = { piece, opts: opts || {} };
    if (this._capture) {
      this._capture.push({ zone, matKey, item });
      return;
    }
    const key = zone + '|' + matKey;
    let b = this.batches.get(key);
    if (!b) {
      b = { zone, matKey, items: [] };
      this.batches.set(key, b);
    }
    b.items.push(item);
  }

  _segLen(matKey, opts) {
    if (opts && opts.seg) return opts.seg;
    const d = this.defs.get(matKey);
    if (d && d.seg) return d.seg;
    return d && (d.kind === 'baked' || d.kind === 'lit') ? 1.6 : 1e9;
  }

  // Quad from corner o with edge vectors U and V. Faces along U x V.
  quad(zone, matKey, o, U, V, opts = {}) {
    const seg = this._segLen(matKey, opts);
    const lu = len3(U), lv = len3(V);
    const su = Math.max(1, Math.min(48, Math.ceil(lu / seg)));
    const sv = Math.max(1, Math.min(48, Math.ceil(lv / seg)));
    const p = new Piece(su * sv * 6);
    this._quadInto(p, o, U, V, su, sv, matKey, opts);
    this._emit(zone, matKey, p, opts);
    if (opts.solid) this._solidFromPiece(p, opts.solid);
  }

  _quadInto(p, o, U, V, su, sv, matKey, opts) {
    const N = cross3(U, V);
    const ln = len3(N) || 1;
    const nx = N[0] / ln, ny = N[1] / ln, nz = N[2] / ln;
    const lu = len3(U) || 1, lv = len3(V) || 1;
    const Uh = [U[0] / lu, U[1] / lu, U[2] / lu], Vh = [V[0] / lv, V[1] / lv, V[2] / lv];
    const def = this.defs.get(matKey);
    const tile = opts.tile || (def && def.tile) || 1;
    const unit = opts.uv === 'unit';
    const uvRect = opts.uvRect || [0, 0, 1, 1];
    const off = opts.uvOffset || [0, 0];
    const vert = (i, j) => {
      const fu = i / su, fv = j / sv;
      return [o[0] + U[0] * fu + V[0] * fv, o[1] + U[1] * fu + V[1] * fv, o[2] + U[2] * fu + V[2] * fv, fu, fv];
    };
    const put = (v) => {
      const k = p.n;
      p.pos[k * 3] = v[0]; p.pos[k * 3 + 1] = v[1]; p.pos[k * 3 + 2] = v[2];
      p.nor[k * 3] = nx; p.nor[k * 3 + 1] = ny; p.nor[k * 3 + 2] = nz;
      if (unit) {
        p.uv[k * 2] = uvRect[0] + (uvRect[2] - uvRect[0]) * v[3];
        p.uv[k * 2 + 1] = uvRect[1] + (uvRect[3] - uvRect[1]) * v[4];
      } else {
        p.uv[k * 2] = (v[0] * Uh[0] + v[1] * Uh[1] + v[2] * Uh[2]) / tile + off[0];
        p.uv[k * 2 + 1] = (v[0] * Vh[0] + v[1] * Vh[1] + v[2] * Vh[2]) / tile + off[1];
      }
      p.n++;
    };
    for (let j = 0; j < sv; j++) {
      for (let i = 0; i < su; i++) {
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i + 1, j + 1), d = vert(i, j + 1);
        put(a); put(b); put(c);
        put(a); put(c); put(d);
      }
    }
  }

  // Axis-aligned box from min corner a to max corner b.
  box(zone, matKey, a, b, opts = {}) {
    const faces = opts.faces || ALL_FACES.filter((f) => !(opts.skip || '').includes(f));
    const seg = this._segLen(matKey, opts);
    let count = 0;
    const plans = faces.map((f) => {
      const q = FACE_DEFS[f](a, b);
      const su = Math.max(1, Math.min(48, Math.ceil(len3(q.U) / seg)));
      const sv = Math.max(1, Math.min(48, Math.ceil(len3(q.V) / seg)));
      count += su * sv * 6;
      return { q, su, sv, f };
    });
    const p = new Piece(count);
    for (const { q, su, sv, f } of plans) {
      const fo = opts.faceUV && opts.faceUV[f] ? { ...opts, uv: 'unit', uvRect: opts.faceUV[f] } : opts;
      this._quadInto(p, q.o, q.U, q.V, su, sv, matKey, fo);
    }
    this._emit(zone, matKey, p, opts);
    if (opts.solid) this.solid(a[0], b[0], a[2], b[2], a[1], b[1], opts.solid);
    return p;
  }

  // Rotated box: center c, size s, Euler rotation r (radians, order YXZ).
  rbox(zone, matKey, c, s, r, opts = {}) {
    const hx = s[0] / 2, hy = s[1] / 2, hz = s[2] / 2;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0] || 0, r[1] || 0, r[2] || 0, 'YXZ'));
    m.setPosition(c[0], c[1], c[2]);
    this._transformed(zone, matKey, m, opts, () => this.box(zone, matKey, [-hx, -hy, -hz], [hx, hy, hz], { ...opts, solid: false }));
  }

  // Cylinder (or cone) standing on y, centered at x,z. rot rotates around the center.
  cyl(zone, matKey, x, y, z, rTop, rBot, h, seg = 12, opts = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, !!opts.open);
    const m = new THREE.Matrix4();
    if (opts.rot) m.makeRotationFromEuler(new THREE.Euler(opts.rot[0] || 0, opts.rot[1] || 0, opts.rot[2] || 0, 'YXZ'));
    m.setPosition(x, y + (opts.rot ? 0 : h / 2), z);
    this.geom(zone, matKey, g, m, opts);
    if (opts.solid) {
      const r = Math.max(rTop, rBot);
      this.solid(x - r, x + r, z - r, z + r, y, y + h, opts.solid);
    }
  }

  // Any THREE geometry, transformed by matrix m.
  geom(zone, matKey, g, m, opts = {}) {
    let gg = g.index ? g.toNonIndexed() : g;
    if (m) gg.applyMatrix4(m);
    if (!gg.attributes.normal) gg.computeVertexNormals();
    const n = gg.attributes.position.count;
    const p = new Piece(n);
    p.pos.set(gg.attributes.position.array);
    p.nor.set(gg.attributes.normal.array);
    p.n = n;
    if (opts.uv === 'unit' && gg.attributes.uv) {
      p.uv.set(gg.attributes.uv.array);
    } else {
      const def = this.defs.get(matKey);
      const tile = opts.tile || (def && def.tile) || 1;
      boxMapUV(p, tile);
    }
    this._emit(zone, matKey, p, opts);
    g.dispose();
    if (gg !== g) gg.dispose();
  }

  _transformed(zone, matKey, m, opts, fn) {
    const prev = this._capture;
    const cap = [];
    this._capture = cap;
    fn();
    this._capture = prev;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const def = this.defs.get(matKey);
    const tile = opts.tile || (def && def.tile) || 1;
    for (const c of cap) {
      const p = c.item.piece;
      for (let i = 0; i < p.n; i++) {
        v.fromArray(p.pos, i * 3).applyMatrix4(m).toArray(p.pos, i * 3);
        v.fromArray(p.nor, i * 3).applyMatrix3(nm).normalize().toArray(p.nor, i * 3);
      }
      if (opts.uv !== 'unit' && !opts.faceUV) boxMapUV(p, tile);
      this._emit(c.zone, c.matKey, p, c.item.opts);
    }
  }

  // Builds a standalone (movable) group from primitives emitted inside fn, pivoted at `pivot`.
  standalone(zone, pivot, fn) {
    const prev = this._capture;
    const cap = [];
    this._capture = cap;
    fn();
    this._capture = prev;
    const byMat = new Map();
    for (const c of cap) {
      if (!byMat.has(c.matKey)) byMat.set(c.matKey, []);
      byMat.get(c.matKey).push(c.item);
    }
    const group = new THREE.Group();
    group.position.set(pivot[0], pivot[1], pivot[2]);
    for (const [matKey, items] of byMat) {
      const mesh = this._mergeItems(zone, matKey, items, pivot);
      group.add(mesh);
    }
    return group;
  }

  solid(x0, x1, z0, z1, y0, y1, tag) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const c = { x0, x1, z0, z1, y0: y0 ?? -10, y1: y1 ?? 100, on: true, tag: typeof tag === 'string' ? tag : null };
    this.colliders.push(c);
    return c;
  }

  _solidFromPiece(p, tag) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.n; i++) {
      const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    return this.solid(x0, x1, z0, z1, y0, y1, tag);
  }

  floorRect(x0, x1, z0, z1, y, tag) {
    this.floors.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), fn: null, y, tag });
  }

  floorFn(x0, x1, z0, z1, fn, tag) {
    this.floors.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), fn, y: 0, tag });
  }

  // ---- architectural helpers ----

  qFloor(zone, mat, x0, x1, z0, z1, y, opts) {
    this.quad(zone, mat, [x0, y, z1], [x1 - x0, 0, 0], [0, 0, -(z1 - z0)], opts);
  }

  qCeil(zone, mat, x0, x1, z0, z1, y, opts) {
    this.quad(zone, mat, [x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], opts);
  }

  // Wall in the plane z = const, facing +z (facing > 0) or -z.
  qWallZ(zone, mat, x0, x1, z, y0, y1, facing, opts) {
    if (x1 - x0 <= 1e-4 || y1 - y0 <= 1e-4) return;
    if (facing > 0) this.quad(zone, mat, [x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0], opts);
    else this.quad(zone, mat, [x1, y0, z], [-(x1 - x0), 0, 0], [0, y1 - y0, 0], opts);
  }

  // Wall in the plane x = const, facing +x (facing > 0) or -x.
  qWallX(zone, mat, x, z0, z1, y0, y1, facing, opts) {
    if (z1 - z0 <= 1e-4 || y1 - y0 <= 1e-4) return;
    if (facing > 0) this.quad(zone, mat, [x, y0, z1], [0, 0, -(z1 - z0)], [0, y1 - y0, 0], opts);
    else this.quad(zone, mat, [x, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], opts);
  }

  wallZHoles(zone, mat, x0, x1, z, y0, y1, facing, holes, opts) {
    const hs = holes.slice().sort((a, b) => a.x0 - b.x0);
    let cx = x0;
    for (const h of hs) {
      if (h.x0 > cx) this.qWallZ(zone, mat, cx, h.x0, z, y0, y1, facing, opts);
      if (h.y0 > y0) this.qWallZ(zone, mat, h.x0, h.x1, z, y0, h.y0, facing, opts);
      if (h.y1 < y1) this.qWallZ(zone, mat, h.x0, h.x1, z, h.y1, y1, facing, opts);
      cx = Math.max(cx, h.x1);
    }
    if (cx < x1) this.qWallZ(zone, mat, cx, x1, z, y0, y1, facing, opts);
  }

  wallXHoles(zone, mat, x, z0, z1, y0, y1, facing, holes, opts) {
    const hs = holes.slice().sort((a, b) => a.z0 - b.z0);
    let cz = z0;
    for (const h of hs) {
      if (h.z0 > cz) this.qWallX(zone, mat, x, cz, h.z0, y0, y1, facing, opts);
      if (h.y0 > y0) this.qWallX(zone, mat, x, h.z0, h.z1, y0, h.y0, facing, opts);
      if (h.y1 < y1) this.qWallX(zone, mat, x, h.z0, h.z1, h.y1, y1, facing, opts);
      cz = Math.max(cz, h.z1);
    }
    if (cz < z1) this.qWallX(zone, mat, x, cz, z1, y0, y1, facing, opts);
  }

  // Cylinder between two points.
  tube(zone, mat, p0, p1, r, seg = 8, opts = {}) {
    const dir = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const L = dir.length();
    if (L < 1e-4) return;
    const g = new THREE.CylinderGeometry(r, r, L, seg, 1, !!opts.open);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), q, new THREE.Vector3(1, 1, 1));
    this.geom(zone, mat, g, m, opts);
  }

  // Flat sign/poster quad facing +z/-z/+x/-x, centered at c with width w and height h.
  sign(zone, mat, c, w, h, facing, opts = {}) {
    const [x, y, z] = c;
    const o = { ...opts, uv: 'unit' };
    if (facing === '+z') this.quad(zone, mat, [x - w / 2, y - h / 2, z], [w, 0, 0], [0, h, 0], o);
    else if (facing === '-z') this.quad(zone, mat, [x + w / 2, y - h / 2, z], [-w, 0, 0], [0, h, 0], o);
    else if (facing === '+x') this.quad(zone, mat, [x, y - h / 2, z + w / 2], [0, 0, -w], [0, h, 0], o);
    else this.quad(zone, mat, [x, y - h / 2, z - w / 2], [0, 0, w], [0, h, 0], o);
  }

  // ---- baking and merging ----

  _bake(zoneName, item, out, offset) {
    const Z = this.zone(zoneName);
    const { piece: p, opts } = item;
    const amb = Z.ambient;
    const lights = opts.noLights ? [] : Z.lights;
    const rooms = Z.rooms;
    const gAO = Z.groundAO;
    const tint = opts.tint || null;
    const gain = opts.light ?? 1;
    const flat = opts.flat;
    for (let i = 0; i < p.n; i++) {
      const px = p.pos[i * 3], py = p.pos[i * 3 + 1], pz = p.pos[i * 3 + 2];
      const nx = p.nor[i * 3], ny = p.nor[i * 3 + 1], nz = p.nor[i * 3 + 2];
      let r, g, b;
      if (flat) {
        r = flat[0]; g = flat[1]; b = flat[2];
      } else {
        r = amb[0]; g = amb[1]; b = amb[2];
        for (let k = 0; k < lights.length; k++) {
          const L = lights[k];
          const dx = L.p[0] - px, dy = L.p[1] - py, dz = L.p[2] - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > L.range * L.range) continue;
          const d = Math.sqrt(d2) || 1e-4;
          let ndl = (nx * dx + ny * dy + nz * dz) / d;
          ndl = (ndl + L.wrap) / (1 + L.wrap);
          if (ndl <= 0) continue;
          const q = d / L.range;
          const win = (1 - q * q) * (1 - q * q);
          let att = win / (1 + (d * d) / (L.r0 * L.r0));
          if (L.dir) {
            const cs = -(dx * L.dir[0] + dy * L.dir[1] + dz * L.dir[2]) / d;
            att *= smoothstep(L.cosOut, L.cosIn, cs);
            if (att <= 0) continue;
          }
          const s = L.i * ndl * att;
          r += L.c[0] * s; g += L.c[1] * s; b += L.c[2] * s;
        }
        let ao = 1;
        if (opts.ao !== false) {
          for (let k = 0; k < rooms.length; k++) {
            const R = rooms[k];
            if (px < R.x0 - 0.05 || px > R.x1 + 0.05 || pz < R.z0 - 0.05 || pz > R.z1 + 0.05 || py < R.y0 - 0.05 || py > R.y1 + 0.05) continue;
            const dWall = Math.min(px - R.x0, R.x1 - px, pz - R.z0, R.z1 - pz);
            const dFloor = py - R.y0, dCeil = R.y1 - py;
            if (ny > 0.6) ao = 0.62 + 0.38 * smoothstep(0, 1.3, dWall);
            else if (ny < -0.6) ao = 0.72 + 0.28 * smoothstep(0, 1.5, dWall);
            else ao = (0.58 + 0.42 * smoothstep(0, 1.1, dFloor)) * (0.8 + 0.2 * smoothstep(0, 1.2, dCeil));
            break;
          }
          if (gAO && ny < 0.6) ao *= gAO.min + (1 - gAO.min) * smoothstep(0, gAO.range, py - gAO.y);
        }
        r *= ao * gain; g *= ao * gain; b *= ao * gain;
      }
      if (tint) { r *= tint[0]; g *= tint[1]; b *= tint[2]; }
      out[(offset + i) * 3] = Math.min(r, 2.5);
      out[(offset + i) * 3 + 1] = Math.min(g, 2.5);
      out[(offset + i) * 3 + 2] = Math.min(b, 2.5);
    }
  }

  _mergeItems(zone, matKey, items, pivot) {
    const def = this.defs.get(matKey);
    const material = this.material(matKey);
    let total = 0;
    for (const it of items) total += it.piece.n;
    const pos = new Float32Array(total * 3);
    const needNormals = def.kind === 'lit';
    const needUV = !!def.map;
    const needColor = def.kind === 'baked' || def.kind === 'lit';
    const nor = needNormals ? new Float32Array(total * 3) : null;
    const uv = needUV ? new Float32Array(total * 2) : null;
    const col = needColor ? new Float32Array(total * 3) : null;
    let o = 0;
    for (const it of items) {
      const p = it.piece;
      pos.set(p.pos.subarray(0, p.n * 3), o * 3);
      if (nor) nor.set(p.nor.subarray(0, p.n * 3), o * 3);
      if (uv) uv.set(p.uv.subarray(0, p.n * 2), o * 2);
      if (col) {
        if (def.kind === 'lit') this._bakeAOOnly(zone, it, col, o);
        else this._bake(zone, it, col, o);
      }
      o += p.n;
    }
    if (pivot) {
      for (let i = 0; i < total; i++) {
        pos[i * 3] -= pivot[0]; pos[i * 3 + 1] -= pivot[1]; pos[i * 3 + 2] -= pivot[2];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = zone + ':' + matKey;
    if (def.kind === 'lit') {
      mesh.castShadow = def.castShadow !== false;
      mesh.receiveShadow = true;
    }
    if (def.renderOrder) mesh.renderOrder = def.renderOrder;
    return mesh;
  }

  _bakeAOOnly(zone, it, out, offset) {
    const Z = this.zone(zone);
    const p = it.piece;
    const gAO = Z.groundAO;
    const tint = it.opts.tint;
    for (let i = 0; i < p.n; i++) {
      const py = p.pos[i * 3 + 1], ny = p.nor[i * 3 + 1];
      let ao = 1;
      if (gAO && ny < 0.6 && it.opts.ao !== false) ao = gAO.min + (1 - gAO.min) * smoothstep(0, gAO.range, py - gAO.y);
      out[(offset + i) * 3] = ao * (tint ? tint[0] : 1);
      out[(offset + i) * 3 + 1] = ao * (tint ? tint[1] : 1);
      out[(offset + i) * 3 + 2] = ao * (tint ? tint[2] : 1);
    }
  }

  finalize() {
    let draws = 0, verts = 0;
    for (const b of this.batches.values()) {
      const mesh = this._mergeItems(b.zone, b.matKey, b.items, null);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group(b.zone.split('/')[0]).add(mesh);
      draws++;
      verts += mesh.geometry.attributes.position.count;
    }
    this.batches.clear();
    return { draws, verts };
  }
}

// Planar box mapping in world units for arbitrary triangles.
export function boxMapUV(p, tile) {
  for (let t = 0; t < p.n; t += 3) {
    const i0 = t * 3, i1 = i0 + 3, i2 = i0 + 6;
    const ax = p.pos[i1] - p.pos[i0], ay = p.pos[i1 + 1] - p.pos[i0 + 1], az = p.pos[i1 + 2] - p.pos[i0 + 2];
    const bx = p.pos[i2] - p.pos[i0], by = p.pos[i2 + 1] - p.pos[i0 + 1], bz = p.pos[i2 + 2] - p.pos[i0 + 2];
    const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
    for (let k = 0; k < 3; k++) {
      const v = t + k;
      const x = p.pos[v * 3], y = p.pos[v * 3 + 1], z = p.pos[v * 3 + 2];
      let u, w;
      if (ny >= nx && ny >= nz) { u = x; w = -z; }
      else if (nx >= nz) { u = -z; w = y; }
      else { u = x; w = y; }
      p.uv[v * 2] = u / tile;
      p.uv[v * 2 + 1] = w / tile;
    }
  }
}
