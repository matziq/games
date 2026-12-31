import * as THREE from 'three';
import { zoneAt } from './config.js';
import { makeCanvas, font } from './textures.js';

const DELAY = 120; // ms of interpolation delay for remote movement
const ZONE_GROUP = { theater: 'theater', tunnel: 'theater', booth: 'booth', stair: 'stair', corrE: 'corrE', corrW: 'corrW', lobby: 'lobby', outside: 'ext' };
const ZONE_LIGHT = { outside: 0.95, lobby: 0.92, corrE: 0.78, corrW: 0.78, stair: 0.72, booth: 0.8, tunnel: 0.42 };
const SKIN = [0.93, 0.82, 0.72];
const VISOR = [0.08, 0.09, 0.12];

// Simple fixed lighting baked into vertex colors, so avatars cost no light calculations.
function shade(geo, tint) {
  const nor = geo.attributes.normal;
  const col = new Float32Array(nor.count * 3);
  const lx = 0.38, ly = 0.78, lz = -0.5, ll = Math.hypot(lx, ly, lz);
  for (let i = 0; i < nor.count; i++) {
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const d = Math.max(0, (nx * lx + ny * ly + nz * lz) / ll);
    const v = 0.4 + 0.32 * (0.5 + 0.5 * ny) + 0.36 * d;
    col[i * 3] = v * tint[0];
    col[i * 3 + 1] = v * tint[1];
    col[i * 3 + 2] = v * tint[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

const M = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

function merge(parts) {
  let total = 0;
  const ready = parts.map(([geo, m, tint]) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.applyMatrix4(m);
    shade(g, tint || [1, 1, 1]);
    total += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of ready) {
    pos.set(g.attributes.position.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

function nameTexture(name, color) {
  const { c, g } = makeCanvas(512, 96);
  g.font = font(600, 46);
  const tw = Math.min(470, g.measureText(name).width);
  const w = tw + 56, x = (512 - w) / 2;
  g.fillStyle = 'rgba(10,12,20,0.72)';
  g.beginPath();
  g.roundRect(x, 14, w, 68, 34);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = color;
  g.stroke();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 256, 50, 470);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Other people on the LAN. Each avatar is two draw calls (body, head) plus a name tag.
export class Avatars {
  constructor(scene, seats) {
    this.seats = seats;
    this.root = new THREE.Group();
    this.root.name = 'avatars';
    scene.add(this.root);
    this.map = new Map();
    this.geo = {
      stand: merge([
        [cap(0.2, 0.42), M(0, 1.03, 0)],
        [cap(0.085, 0.6), M(-0.1, 0.39, 0)],
        [cap(0.085, 0.6), M(0.1, 0.39, 0)],
        [cap(0.065, 0.46), M(-0.27, 1.02, 0, 0, 0, -0.08)],
        [cap(0.065, 0.46), M(0.27, 1.02, 0, 0, 0, 0.08)]
      ]),
      sit: merge([
        [cap(0.2, 0.36), M(0, 0.86, 0.1, 0.28)],
        [cap(0.085, 0.4), M(-0.1, 0.56, -0.2, Math.PI / 2)],
        [cap(0.085, 0.4), M(0.1, 0.56, -0.2, Math.PI / 2)],
        [cap(0.08, 0.34), M(-0.1, 0.32, -0.48, -0.45)],
        [cap(0.08, 0.34), M(0.1, 0.32, -0.48, -0.45)],
        [cap(0.06, 0.34), M(-0.3, 0.7, -0.06, Math.PI / 2)],
        [cap(0.06, 0.34), M(0.3, 0.7, -0.06, Math.PI / 2)]
      ]),
      head: merge([
        [new THREE.SphereGeometry(0.14, 16, 12), M(0, 0, 0), SKIN],
        [new THREE.BoxGeometry(0.21, 0.055, 0.06), M(0, 0.02, -0.112), VISOR]
      ])
    };
  }

  has(id) { return this.map.has(id); }

  add(p) {
    if (this.map.has(p.id)) this.remove(p.id);
    const base = new THREE.Color(p.color || '#3b8cf0');
    const bodyMat = new THREE.MeshBasicMaterial({ color: base.clone(), vertexColors: true });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    const root = new THREE.Group();
    const body = new THREE.Mesh(this.geo.stand, bodyMat);
    const head = new THREE.Mesh(this.geo.head, headMat);
    head.position.y = 1.6;
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture(p.name, p.color), transparent: true, depthWrite: false, fog: false }));
    tag.scale.set(0.96, 0.18, 1);
    tag.position.y = 2.0;
    root.add(body, head, tag);
    root.visible = false;
    this.root.add(root);
    this.map.set(p.id, { id: p.id, base, bodyMat, headMat, root, body, head, tag, buf: [], k: -1, seat: -2, s: { x: 0, y: 0, z: 0, yaw: 0, seat: -1 }, key: '' });
  }

  remove(id) {
    const a = this.map.get(id);
    if (!a) return;
    this.root.remove(a.root);
    a.bodyMat.dispose();
    a.headMat.dispose();
    a.tag.material.map.dispose();
    a.tag.material.dispose();
    this.map.delete(id);
  }

  clear() {
    for (const id of [...this.map.keys()]) this.remove(id);
  }

  setPose(id, p, now) {
    const a = this.map.get(id);
    if (!a) return;
    a.buf.push({ t: now, x: p.x, y: p.y, z: p.z, yaw: p.yaw, seat: p.seat ?? -1 });
    if (a.buf.length > 12) a.buf.splice(0, a.buf.length - 12);
  }

  _sample(a, t) {
    const b = a.buf, s = a.s;
    if (!b.length) return null;
    let i = b.length - 1;
    while (i > 0 && b[i].t > t) i--;
    const p = b[i], q = b[i + 1];
    if (!q || t <= p.t) {
      s.x = p.x; s.y = p.y; s.z = p.z; s.yaw = p.yaw; s.seat = p.seat;
    } else {
      const f = Math.min(1, (t - p.t) / Math.max(1, q.t - p.t));
      const r = p.seat !== q.seat ? (f < 0.5 ? p : q) : null;
      if (r) {
        s.x = r.x; s.y = r.y; s.z = r.z; s.yaw = r.yaw; s.seat = r.seat;
      } else {
        const dy = Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw));
        s.x = p.x + (q.x - p.x) * f;
        s.y = p.y + (q.y - p.y) * f;
        s.z = p.z + (q.z - p.z) * f;
        s.yaw = p.yaw + dy * f;
        s.seat = p.seat;
      }
    }
    if (i > 1) b.splice(0, i - 1);
    return s;
  }

  // visible: Set of render-group names drawn this frame; level: theater house-light level.
  update(now, visible, level) {
    let changed = false;
    for (const a of this.map.values()) {
      const s = this._sample(a, now - DELAY);
      const seat = s && s.seat >= 0 ? this.seats[s.seat] : null;
      const zone = !s ? null : seat ? 'theater' : zoneAt(s.x, s.y, s.z);
      const show = !!zone && visible.has(ZONE_GROUP[zone]);
      if (a.root.visible !== show) { a.root.visible = show; changed = true; }
      if (!show) continue;
      const seatId = seat ? seat.id : -1;
      if (seatId !== a.seat) {
        a.seat = seatId;
        a.body.geometry = seat ? this.geo.sit : this.geo.stand;
        a.head.position.set(0, seat ? 1.1 : 1.6, seat ? 0.14 : 0);
        a.tag.visible = !seat;
        changed = true;
      }
      const x = seat ? seat.x : s.x, y = seat ? seat.y : s.y, z = seat ? seat.z : s.z, yaw = seat ? Math.PI : s.yaw;
      const key = x.toFixed(3) + ',' + y.toFixed(3) + ',' + z.toFixed(3) + ',' + yaw.toFixed(3);
      if (key !== a.key) {
        a.key = key;
        a.root.position.set(x, y, z);
        a.root.rotation.y = yaw;
        changed = true;
      }
      const k = zone === 'theater' ? 0.1 + 0.72 * level : ZONE_LIGHT[zone] ?? 0.8;
      if (Math.abs(k - a.k) > 0.004) {
        a.k = k;
        a.bodyMat.color.copy(a.base).multiplyScalar(k);
        a.headMat.color.setScalar(k);
        changed = true;
      }
    }
    return changed;
  }
}
